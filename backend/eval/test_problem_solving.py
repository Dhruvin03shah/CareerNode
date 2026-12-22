import unittest
from unittest.mock import patch

from backend.agents.adaptive_logic import MAX_QUESTIONS
from backend.agents.dsa import PROBLEMS, dsa_question
from backend.agents.interview_agent import interview_agent


class ProblemSolvingTests(unittest.TestCase):
    @patch("backend.agents.interview_agent.call_llm")
    def test_project_does_not_override_focus(self, prompt):
        state = dict(focus="problem_solving", role="Data Analyst", company="Amazon",
                     extracted_projects=[{"name": "TicketSense", "description": "DistilBERT"}])
        result = interview_agent(state)
        prompt.assert_not_called()
        question = result["current_question"]
        problem = next(p for p in PROBLEMS["easy"] if p in question)
        for depth in (1, 2):
            state.update(questions=[question], depth_level=depth)
            question = interview_agent(state)["current_question"]
            self.assertIn(problem, question)
        self.assertIn("space", question)

    def test_no_repeats(self):
        for level, pool in PROBLEMS.items():
            history = []
            for _ in range(MAX_QUESTIONS):
                question = dsa_question({"questions": history}, level)
                problem = next(p for p in pool if p in question)
                self.assertFalse(any(problem in old for old in history))
                history.append(question)
