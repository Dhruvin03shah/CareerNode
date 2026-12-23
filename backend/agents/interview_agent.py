"""Choose from category-specific questions. Rank unused topics locally."""
import random
import re

from backend.agents.adaptive_logic import compute_difficulty, select_probe
from backend.agents.dsa import dsa_question, PROBLEMS, GREETING, PROMPTS
from backend.tools.logger import log_agent


ROTATION = ("technical", "behavioral", "problem_solving", "system_design")

TOPICS = {
    "technical": (
        "how a SQL join can unexpectedly duplicate rows",
        "how SQL window functions differ from grouped aggregates",
        "how to handle missing values without biasing an analysis",
        "how to verify that a dashboard metric is calculated correctly",
        "how to detect data leakage when training a model",
        "how precision and recall affect the choice of a classification threshold",
        "how to diagnose overfitting in a trained model",
        "how tokenization affects a language model's predictions",
        "how to interpret a confidence interval in an experiment",
        "how to debug a failing automated test",
        "how to reproduce a bug that only occurs in production",
        "how to trace a memory leak in an application",
        "how asynchronous code handles errors",
        "how database transactions prevent partial updates",
        "how to inspect a slow SQL query using its execution plan",
        "how to verify that an API response matches its contract",
        "how browser rendering affects page performance",
        "how to prevent stale state in a React component",
        "how to test keyboard accessibility in a form",
        "how to validate inputs at a service boundary",
        "how to isolate a dependency in a unit test",
        "how to resolve a version conflict between dependencies",
        "how to debug a failing deployment using logs",
        "how to distinguish authentication from authorization in code",
    ),
    "system_design": (
        "a real-time sales analytics dashboard",
        "an order tracking service",
        "a marketplace inventory reservation service",
        "a log aggregation platform",
        "a notification service for delivery updates",
        "a searchable product catalog",
        "a URL shortening service",
        "a shared document editing service",
        "an event ingestion pipeline for clickstream analytics",
        "a scheduled reporting platform",
        "a model prediction service",
        "a support ticket routing platform",
        "a photo sharing service",
        "a distributed job scheduler",
        "a video streaming platform",
    ),
    "behavioral": (
        "you disagreed with a teammate about a decision",
        "you took ownership of a mistake",
        "you had to communicate a delay to a stakeholder",
        "you helped a struggling colleague",
        "you received difficult feedback",
        "you had to prioritize competing deadlines",
        "you led a team without formal authority",
        "you challenged an unrealistic request",
        "you made a decision with incomplete information",
        "you explained a complex idea to a nontechnical audience",
        "you changed your mind after hearing another perspective",
        "you resolved a conflict between teams",
        "you took initiative on an overlooked problem",
        "you had to rebuild trust after a setback",
    ),
}

# Each row has easy, medium and hard variants followed by two probes.
TEMPLATES = {
    "technical": (
        "Can you explain {} with a concrete example?",
        "Walk me through {}. How would you verify the result?",
        "Explain {}. What subtle failure could escape a basic test, and how would you uncover it?",
        "Thinking about {}, can you walk through one concrete example step by step?",
        "When considering {}, what test would expose a subtle mistake, and what result would you expect?",
    ),
    "system_design": (
        "How would you design {}? Walk me through the main components and data flow.",
        "How would you design {} to handle a tenfold traffic spike? Explain your storage and scaling choices.",
        "Design {} across multiple regions. How would you handle a regional outage while balancing latency and consistency?",
        "In your design for {}, where would the first bottleneck appear and how would you address it?",
        "For {}, how would your architecture recover from a storage outage without losing accepted writes?",
    ),
    "behavioral": (
        "Tell me about a time {}. What did you do and what happened?",
        "Describe a time {}. How did you decide what to do, and how did it affect others?",
        "Tell me about a high-stakes situation where {}. What competing interests did you weigh and what did you learn?",
        "When {}, what action did you personally take and how did others respond?",
        "Looking back at the time {}, what evidence showed the impact of your actions and what would you change?",
    ),
}


def active_focus(state):
    focus = state.get("focus", "balanced")
    if focus in ROTATION:
        return focus
    previous = state.get("question_focus")
    if previous not in ROTATION:
        return ROTATION[len(state.get("questions", [])) % len(ROTATION)]
    if state.get("depth_level"):
        return previous
    return ROTATION[(ROTATION.index(previous) + 1) % len(ROTATION)]


# Match related tools and job names even when a question uses different words.
_DOMAINS = (
    (r"data analyst|analytics|business intelligence|power bi|tableau|sql|pandas",
     r"sql|dashboard|analytics|reporting|missing values|experiment|database|stakeholder"),
    (r"data scien|machine learning|\bml\b|\bai\b|nlp|pytorch|tensorflow|llm",
     r"model|training|classification|tokenization|experiment|missing values|prediction"),
    (r"front.?end|react|angular|vue|javascript|typescript|\bcss\b",
     r"react|browser|accessibility|asynchronous|api|photo|document|video"),
    (r"back.?end|java\b|django|fastapi|node\.?js|data engineer|postgres|microservice",
     r"api|database|service|distributed|pipeline|sql|asynchronous|authorization|scheduler"),
    (r"devops|cloud|reliability|aws|kubernetes|infrastructure",
     r"deployment|production|memory|logs?|distributed|scheduler|pipeline"),
    (r"test|\bqa\b|quality assurance|selenium",
     r"test|bug|verify|automated|validate"),
    (r"lead|manager|product|director", r"team|stakeholder|deadlines|feedback|conflict|priority"),
)


def choose_topic(state, options):
    role = state.get("role", "").lower()
    skills = " ".join(state.get("extracted_skills") or state.get("skills", [])).lower()
    weak = " ".join(state.get("weak_topics", [])).lower()
    history = " ".join(state.get("questions", [])[-2:]).lower()
    terms = set(re.findall(r"[a-z]{3,}", skills)) - {"and", "the", "for", "with"}

    def rank(topic):
        text = topic.lower()
        score = 3 * len(terms.intersection(re.findall(r"[a-z]{3,}", text)))
        for profile, related in _DOMAINS:
            if re.search(related, text):
                score += 5 * bool(re.search(profile, role))
                score += 2 * bool(re.search(profile, skills))
                score += bool(re.search(profile, weak))
                score -= 2 * bool(re.search(related, history))
        return score, random.random()

    return max(options, key=rank)


def focused_question(state, focus, difficulty):
    if focus == "problem_solving":
        return dsa_question(state, difficulty)

    history = state.get("questions", [])
    depth = state.get("depth_level", 0)
    pool = TOPICS[focus]
    templates = TEMPLATES[focus]
    if history and depth in (1, 2):
        for topic in pool:
            if topic in history[-1]:
                return select_probe(state, templates[3].format(topic), templates[4].format(topic))

    unused = [t for t in pool if not any(t in question for question in history)]
    topic = choose_topic(state, unused or pool)
    template = templates[("easy", "medium", "hard").index(difficulty)]
    greeting = "Welcome! " if not history else ""
    return greeting + template.format(topic)


def interview_agent(state: dict) -> dict:
    focus = active_focus(state)
    difficulty = compute_difficulty(state)
    log_agent("InterviewAgent", f"Selecting {difficulty} question for {focus}")
    question = focused_question(state, focus, difficulty)
    return {
        "questions": [question],
        "question_focus": focus,
        "current_question": question,
        "question_count": len(state.get("questions", [])) + 1,
        "difficulty": difficulty,
        "last_answer": (state.get("answers") or [""])[-1],
        "user_confidence": None,
    }

# Only literal bank questions are eligible for cross-user audio reuse.
PUBLIC_QUESTIONS = frozenset(
    greeting + template.format(topic)
    for focus, topics in TOPICS.items() for topic in topics
    for template in TEMPLATES[focus] for greeting in ("", "Welcome! ")
) | frozenset(
    f"{greeting}{problem} {prompt}"
    for pool in PROBLEMS.values() for problem in pool
    for prompt in PROMPTS for greeting in ("", GREETING)
)
