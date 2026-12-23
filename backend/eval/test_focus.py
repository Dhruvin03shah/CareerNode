from unittest import TestCase
from unittest.mock import patch

from backend.agents.adaptive_logic import should_continue
from backend.agents.interview_agent import ROTATION, TOPICS, TEMPLATES, interview_agent
from backend.agents.evaluator_agent import evaluator_agent


class FocusTests(TestCase):
    def test_local_selection_stays_in_category(self):
        for mode, pool in TOPICS.items():
            history = []
            for i in range(10):
                state = dict(focus=mode, questions=history, scores=[9] * i)
                result = interview_agent(state)
                question = result["current_question"]
                self.assertEqual(result["question_focus"], mode)
                topic = next(t for t in pool if t in question)
                self.assertFalse(any(topic in old for old in history))
                self.assertNotIn("DistilBERT", question)
                history.append(question)

    def test_probes_keep_topic(self):
        for mode, pool in TOPICS.items():
            state = dict(focus=mode, questions=[])
            for depth in range(3):
                state["depth_level"] = depth
                question = interview_agent(state)["current_question"]
                state["questions"].append(question)
                if not depth:
                    topic = next(t for t in pool if t in question)
                self.assertIn(topic, question)
                if depth:
                    self.assertEqual(question, TEMPLATES[mode][2+depth].format(topic))


    @patch("backend.agents.evaluator_agent.call_llm", return_value='{"score":6,"assessment":"The idea is incomplete.","improvement":"Add detail."}')
    def test_balanced_rotation_and_scoring(self, grader):
        state = dict(focus="balanced", questions=[], current_answer="Just some basic ideas")
        for mode in ROTATION:
            result = interview_agent(state)
            self.assertEqual(result["question_focus"], mode)
            state["questions"].append(result["current_question"])
            state["question_focus"] = mode
            state["current_question"] = "stale question"
            state.update(evaluator_agent(state))
            self.assertIn(state["questions"][-1], grader.call_args.args[0])
            if len(state["questions"]) < 4:
                self.assertEqual(state["depth_level"], 0)
        self.assertEqual(state["depth_level"], 1)
        self.assertEqual(interview_agent(state)["question_focus"], "system_design")
        state["depth_level"] = 0
        self.assertEqual(interview_agent(state)["question_focus"], "technical")
        self.assertTrue(should_continue(dict(focus="balanced", questions=["a","b","c"],
                                             scores=[9,9,9], topics_covered=list(ROTATION[:3]))))

    def test_local_ranking_uses_role_and_skill(self):
        for role, skill in [("Data Analyst", "SQL"), ("Frontend Developer", "React")]:
            result = interview_agent(dict(role=role, skills=[skill], focus="technical"))
            self.assertIn(skill, result["current_question"])

    def test_probe_suggestion_stays_on_topic_and_does_not_repeat(self):
        state = dict(focus="problem_solving", questions=[], answer_review={"probe": 2})
        for depth in (0, 1, 2):
            state["depth_level"] = depth
            state["questions"].append(interview_agent(state)["current_question"])
        self.assertIn("space costs", state["questions"][1])
        self.assertIn("edge case", state["questions"][2])
