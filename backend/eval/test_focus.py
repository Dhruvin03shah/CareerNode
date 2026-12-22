from unittest import TestCase
from unittest.mock import patch

from backend.agents.adaptive_logic import should_continue
from backend.agents.interview_agent import ROTATION, TOPICS, TEMPLATES, interview_agent
from backend.agents.evaluator_agent import evaluator_agent


class FocusTests(TestCase):
    @patch("backend.agents.interview_agent.call_llm", return_value="Why DistilBERT?")
    def test_invalid_selection_stays_in_category(self, llm):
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

    @patch("backend.agents.interview_agent.call_llm", return_value="1")
    def test_probes_keep_topic(self, llm):
        for mode, pool in TOPICS.items():
            state = dict(focus=mode, questions=[])
            for depth in range(3):
                state["depth_level"] = depth
                question = interview_agent(state)["current_question"]
                state["questions"].append(question)
                self.assertIn(pool[1], question)
                if depth:
                    self.assertEqual(question, TEMPLATES[mode][2+depth].format(pool[1]))
        self.assertEqual(llm.call_count, 3)

    @patch("backend.agents.evaluator_agent.call_llm", return_value='{"score":6,"assessment":"The idea is incomplete.","improvement":"Add detail."}')
    @patch("backend.agents.interview_agent.call_llm", return_value="0")
    def test_balanced_rotation_and_scoring(self, selector, grader):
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
