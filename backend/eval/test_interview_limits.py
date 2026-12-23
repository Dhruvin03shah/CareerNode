"""Offline integration tests through FastAPI, LangGraph and Groq's real SDK."""
import json
import unittest
from unittest.mock import patch

import httpx
from fastapi import FastAPI
from fastapi.testclient import TestClient
from groq import Groq

from backend.api.routes import router, get_current_user
from backend.agents import resume_agent
from backend.tools import llm


def limited(period="TPD", wait="3600"):
    return httpx.Response(429, headers={"Retry-After": wait},
                          json={"error": {"message": f"Rate limit reached ({period})"}})


SUCCESS = ["YES", json.dumps({"skills": ["SQL"], "resume_feedback": "Add numbers.",
                              "ats_data": {"ats_score": 82, "keyword_match_score": 75}})]


class InterviewTests(unittest.TestCase):
    def setUp(self):
        self.replies = []
        self.models = []
        self.user = 1
        app = FastAPI()
        app.include_router(router)
        app.dependency_overrides[get_current_user] = lambda: {"id": self.user}
        self.api = TestClient(app)
        self.addCleanup(self.api.close)
        sdk = Groq(api_key="offline", max_retries=0,
                   http_client=httpx.Client(transport=httpx.MockTransport(self.reply)))
        self.addCleanup(sdk.close)
        self.enterContext(patch.object(llm, "client", sdk))
        self.enterContext(patch.object(llm, "FALLBACK_MODELS", ""))
        self.enterContext(patch.object(llm, "_cooldowns", {}))
        self.enterContext(patch.object(resume_agent, "_cache", {}))
        self.load = self.enterContext(patch.object(resume_agent, "load_resume_analysis", return_value=None))
        self.save = self.enterContext(patch.object(resume_agent, "save_resume_evaluation"))
        self.data = dict(resume_text="SQL analyst experience with dashboards " * 7,
                         role="Analyst", company="Example", focus="problem_solving")

    def reply(self, request):
        self.models.append(json.loads(request.content)["model"])
        value = self.replies.pop(0)
        if isinstance(value, Exception):
            raise value
        if isinstance(value, httpx.Response):
            return value
        return httpx.Response(200, json={"choices": [{"message": {"role": "assistant", "content": value}}]})

    def start(self):
        return self.api.post("/run", data=self.data)

    def test_cache_reused_and_isolated(self):
        self.replies = SUCCESS * 4
        first = self.start()
        self.assertEqual(first.status_code, 200, first.text)
        self.assertTrue(first.json()["questions"])
        self.data["company"] = "Another"
        self.assertEqual(self.start().status_code, 200)
        self.assertEqual(len(self.models), 2)
        self.save.assert_called_once()
        self.user = 2
        self.assertEqual(self.start().status_code, 200)
        self.data["role"] = "Engineer"
        self.assertEqual(self.start().status_code, 200)
        self.data["resume_text"] += " changed"
        self.assertEqual(self.start().status_code, 200)
        self.assertEqual(len(self.models), 8)

    def test_daily_during_parsing_terminates_and_cools_down(self):
        self.replies = ["YES", limited()]
        for _ in range(2):
            response = self.start()
            self.assertEqual(response.status_code, 429, response.text)
            self.assertIn("daily", response.json()["detail"])
            self.assertIn(int(response.headers["retry-after"]), range(3598,3601))
        self.assertEqual(len(self.models), 2)
        self.save.assert_not_called()
        self.assertFalse(resume_agent._cache)

    def test_minute_two_retries(self):
        self.replies = [limited("TPM", "1") for _ in range(3)]
        with patch.object(llm, "time") as clock:
            clock.monotonic.return_value = 0
            def advance(seconds):
                clock.monotonic.return_value += seconds
            clock.sleep.side_effect = advance
            response = self.start()
            self.assertEqual(clock.monotonic.return_value, 2)
        self.assertEqual(response.status_code, 429, response.text)
        self.assertIn("per-minute", response.json()["detail"])
        self.assertEqual(len(self.models), 3)

    def test_daily_fallback(self):
        llm.FALLBACK_MODELS = "backup"
        self.replies = [limited()] + SUCCESS
        response = self.start()
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(self.models, [llm.GROQ_MODEL] + ["backup"] * 2)

    def test_empty_invalid_or_missing_skills_stops(self):
        for value in ("", None, "Dummy response.", "not JSON", '{"skills":[]}'):
            self.replies = ["YES", value]
            self.models.clear()
            response = self.start()
            self.assertEqual(response.status_code, 502, response.text)
            self.assertEqual(len(self.models), 2)
        self.save.assert_not_called()
        self.assertFalse(resume_agent._cache)

    def test_failed_ats_then_clean_retry(self):
        self.replies = SUCCESS[:-1] + ['{"skills":["SQL"],"ats_data":{}}'] + SUCCESS
        self.assertEqual(self.start().status_code, 502)
        self.save.assert_not_called()
        self.assertEqual(self.start().status_code, 200)
        self.save.assert_called_once()

    def test_timeout_exhaustion(self):
        self.replies = [httpx.ReadTimeout("offline")] * 3
        with patch.object(llm, "time") as clock:
            clock.monotonic.return_value = 0
            response = self.start()
        self.assertEqual(response.status_code, 504, response.text)
        self.assertEqual(len(self.models), 3)

    def test_stream_answer_failure_before_sse(self):
        self.replies = SUCCESS + [limited("RPM", "45")]
        state = self.start().json()
        response = self.api.post("/stream-answer", json={"state": state, "answer": "Use a set"})
        self.assertEqual(response.status_code, 429, response.text)
        self.assertEqual(response.headers["retry-after"], "45")

    def test_invalid_document(self):
        self.replies = ["NO"]
        self.assertEqual(self.start().status_code, 422)
        self.assertEqual(len(self.models), 1)

    def test_mixed_limits_return_earliest_retry(self):
        llm.FALLBACK_MODELS = "backup"
        self.replies = [limited(), limited("RPM", "55")]
        response = self.start()
        self.assertEqual(response.status_code, 429)
        self.assertEqual(response.headers["retry-after"], "55")
        self.assertIn("per-minute", response.json()["detail"])
        self.assertEqual(len(self.models), 2)

    def test_rate_headers_without_message(self):
        self.replies = [httpx.Response(429, headers={"x-ratelimit-remaining-requests":"0",
                         "x-ratelimit-reset-requests":"2m59.56s"}, json={"error":{"message":"Limited"}})]
        response = self.start()
        self.assertEqual(response.status_code, 429)
        self.assertIn("daily", response.json()["detail"])
        self.assertEqual(response.headers["retry-after"], "180")

    def test_retry_and_success(self):
        self.replies = [limited("RPM", "0")] + SUCCESS
        response = self.start()
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(len(self.models), 3)

    def test_bad_key_no_retries(self):
        llm.FALLBACK_MODELS = "backup"
        self.replies = [httpx.Response(401, json={"error":{"message":"private provider details"}})]
        response = self.start()
        self.assertEqual(response.status_code, 502)
        self.assertNotIn("private", response.text)
        self.assertEqual(len(self.models), 1)

    def test_streaming_rate_limit(self):
        self.replies = [limited("RPM", "60")]
        with self.assertRaises(llm.InterviewError) as ctx:
            list(llm.stream_llm("test"))
        self.assertEqual(ctx.exception.status, 429)
        self.assertEqual(len(self.models), 1)

    def test_cache_expiry(self):
        self.replies = SUCCESS * 2
        with patch.object(resume_agent, "monotonic", return_value=1) as now:
            self.assertEqual(self.start().status_code, 200)
            now.return_value += resume_agent.CACHE_TTL + 1
            self.assertEqual(self.start().status_code, 200)
        self.assertEqual(len(self.models), 4)

    def test_interrupted_stream_does_not_replay(self):
        from types import SimpleNamespace
        from groq import APIConnectionError

        def chunks():
            delta = SimpleNamespace(content="hello")
            yield SimpleNamespace(choices=[SimpleNamespace(delta=delta)])
            raise APIConnectionError(request=httpx.Request("POST", "https://example.invalid"))

        with patch.object(llm.client.chat.completions, "create", return_value=chunks()) as create:
            stream = llm.stream_llm("test")
            self.assertEqual(next(stream), "hello")
            with self.assertRaises(llm.InterviewError):
                next(stream)
            create.assert_called_once()

    def test_content_review_through_final_answer(self):
        self.replies = SUCCESS.copy()
        state = self.start().json()
        with patch("backend.agents.learning_agent.save_interview"):
            for i in range(10):
                self.replies.append(json.dumps(dict(score=3, assessment=f"Error {i}", improvement="Check duplicates.")))
                if i == 9:
                    self.replies.append("- Practice array problems.")
                response = self.api.post("/answer", json=dict(state=state, answer="An example answer", speaking_duration_s=6))
                self.assertEqual(response.status_code, 200, response.text)
                state = response.json()
                self.assertEqual(len(state["feedback"]), i+1)
                self.assertIn(f"Error {i}", state["feedback"][-1])
                self.assertEqual(state["answer_review"]["verdict"], "Needs work")
                self.assertEqual(state["answer_review"]["score"], 3)
                self.assertEqual(state["confidence_data"]["wpm"], 30)
                self.assertEqual(bool(state.get("learning_path")), i == 9)

    def test_incomplete_review_never_invents_score(self):
        self.replies = SUCCESS + ['{"score":8}']
        response = self.api.post("/answer", json=dict(state=self.start().json(), answer="A response"))
        self.assertEqual(response.status_code, 502)
        self.assertIn("evaluation", response.json()["detail"])

    def test_restart_uses_persistent_analysis(self):
        self.replies = SUCCESS.copy()
        self.assertEqual(self.start().status_code, 200)
        self.load.return_value = self.save.call_args.args[-1]
        resume_agent._cache.clear()
        self.data["focus"] = "technical"
        self.assertEqual(self.start().status_code, 200)
        self.assertEqual(len(self.models), 2)
        self.save.assert_called_once()

    def test_ten_technical_answers_cost_thirteen_calls(self):
        self.data["focus"] = "technical"
        self.replies = SUCCESS.copy()
        state = self.start().json()
        with patch("backend.agents.learning_agent.save_interview"):
            for i in range(10):
                self.replies.append(json.dumps(dict(score=3, assessment="Incomplete", improvement="Add an example.")))
                if i == 9:
                    self.replies.append("- Practice SQL.")
                response = self.api.post("/answer", json=dict(state=state, answer="Not sure"))
                self.assertEqual(response.status_code, 200, response.text)
                state = response.json()
        self.assertEqual(len(self.models), 13)

    def test_only_public_questions_share_audio(self):
        from backend.api.routes import _question_audio
        from backend.agents.interview_agent import interview_agent
        _question_audio.cache_clear()
        self.addCleanup(_question_audio.cache_clear)
        question = interview_agent(dict(focus="technical"))["current_question"]
        with patch("backend.api.routes.text_to_speech", return_value=b"audio") as synth:
            for text in (question, question, "Personal feedback", "Personal feedback"):
                response = self.api.post("/text-to-speech", json={"text": text})
                self.assertEqual(response.content, b"audio")
            self.assertEqual(synth.call_count, 3)
            self.api.post("/text-to-speech", json={"text": question, "speaker": "other"})
            self.assertEqual(synth.call_count, 4)
