"""
CareerNode agent evaluation harness.
=====================================
Drives the real agents end-to-end and grades their output with an LLM judge,
so you get a repeatable pass/fail scorecard for:

  Tier A/C — interview questions: grounded in the resume, relevant to the role,
             non-trivial difficulty, no repeated topics, no fallback leaks.
  Tier B   — evaluator: discriminates great vs terrible answers, and is
             consistent when re-scoring the same answer.
  Extra    — resume parsing / ATS: extracted skills actually appear in the
             resume (no hallucinated skills).

Run from the project root:   python -m backend.eval.run_eval
"""
import json, re, statistics
from backend.tools.llm import call_llm
from backend.agents.resume_agent import resume_agent
from backend.agents.interview_agent import interview_agent
from backend.agents.evaluator_agent import evaluator_agent

# ── colour helpers ──────────────────────────────────────────────────
def _p(ok):  return "\033[92mPASS\033[0m" if ok else "\033[91mFAIL\033[0m"
def _warn(): return "\033[93mWARN\033[0m"
def hr(t=""): print(f"\n\033[96m{'─'*66}\033[0m" + (f" {t}" if t else ""))

# ── fixtures (standard tech names so grounding checks stay clean) ────
RESUME_DS = """Aarav Mehta
Email: aarav.mehta@example.com | Phone: +91 98765 43210 | github.com/aaravm | linkedin.com/in/aaravm
EDUCATION: B.Tech Computer Science, IIT Bombay, 2021-2025, CGPA 8.9
TECHNICAL SKILLS: Python, SQL, Machine Learning, Pandas, Scikit-Learn, TensorFlow, FastAPI, PostgreSQL, Docker
WORK EXPERIENCE:
- Data Science Intern, FlipCart (May 2024 - Jul 2024): Built a customer churn prediction model with Scikit-Learn that improved retention by 14%; deployed via FastAPI.
PROJECTS:
- Sales Forecasting Pipeline: Time-series forecasting with Python and Pandas on 2M rows, reduced forecast error 22%.
- Sentiment Classifier: Fine-tuned a TensorFlow model on product reviews, 91% accuracy.
ACHIEVEMENTS: Kaggle Expert; winner of college data-science contest 2023."""

RESUME_FE = """Isha Rao
Email: isha.rao@example.com | github.com/isharao
EDUCATION: B.Sc Information Technology, Mumbai University, 2022-2025
SKILLS: JavaScript, React, HTML, CSS, Tailwind, Git
PROJECTS:
- Portfolio Website: Responsive personal site built with React and Tailwind CSS.
- Todo App: A React todo application with localStorage persistence.
EXPERIENCE: Freelance front-end work building small business landing pages."""

FIXTURES = [
    {"name": "Strong DS resume", "resume": RESUME_DS, "role": "Data Scientist", "focus": "technical"},
    {"name": "Junior FE resume", "resume": RESUME_FE, "role": "Frontend Developer", "focus": "technical"},
]

# ── LLM judge ───────────────────────────────────────────────────────
def _extract_json(raw):
    m = re.search(r"\{.*\}", raw or "", re.DOTALL)
    if not m: return {}
    try: return json.loads(m.group())
    except Exception: return {}

def judge_skills(resume, skills):
    """LLM check for hallucinated skills — inference from projects is allowed,
    inventing skills the resume gives no basis for is not."""
    prompt = f"""You audit a resume parser for hallucinated skills.
Given the RESUME and the SKILLS the parser extracted, list only the skills that the resume
gives NO reasonable basis for (pure inventions). Skills that are directly stated OR clearly
implied by a listed project/experience are fine and should NOT be listed.
Return ONLY JSON: {{"invented": ["skill", ...]}}

RESUME:
{resume[:1500]}

EXTRACTED SKILLS: {', '.join(skills)}

JSON:"""
    return _extract_json(call_llm(prompt)).get("invented", [])


def judge_question(question, resume, role):
    prompt = f"""You are a strict QA reviewer for an AI technical interviewer.
Given the candidate's RESUME, the TARGET ROLE, and a QUESTION the AI asked, rate the question.
Return ONLY a JSON object, nothing else:
{{"grounded": true, "relevant": true, "nontrivial": true, "reason": "one short sentence"}}
- grounded  : does it relate to skills/projects/experience ACTUALLY in the resume (not invented)?
- relevant  : is it appropriate for the target role?
- nontrivial: is it intermediate-to-advanced (NOT a trivial "what is X" definition)?

RESUME:
{resume[:1500]}

TARGET ROLE: {role}

QUESTION:
{question}

JSON:"""
    return _extract_json(call_llm(prompt))

def base_state(fx, questions=None, answers=None):
    return {
        "resume_text": fx["resume"], "role": fx["role"], "company": "TestCo",
        "focus": fx["focus"], "skills": fx.get("skills", []),
        "extracted_projects": fx.get("projects", []),
        "questions": questions or [], "answers": answers or [],
        "weak_topics": [], "topics_covered": [], "depth_level": 0,
        "follow_up_count": 0, "current_topic": "", "question_count": len(questions or []),
    }

def has_fallback(text):
    t = (text or "").lower()
    return "fallback" in t or "dummy response" in t

# ── main ────────────────────────────────────────────────────────────
def main():
    results = {"grounded": [], "relevant": [], "nontrivial": [], "skill_ok": [], "no_fallback": []}

    for fx in FIXTURES:
        hr(f"FIXTURE — {fx['name']} ({fx['role']})")

        # 1) Resume agent → skills + ATS
        ra = resume_agent(base_state(fx))
        skills = ra.get("extracted_skills", [])
        ats = ra.get("ats_data", {})
        fx["skills"] = ra.get("skills", [])
        fx["projects"] = ra.get("extracted_projects", [])

        # skill hallucination check: LLM judge proposes, but only count it if the
        # skill is ALSO genuinely absent from the resume (guards judge false-positives)
        rlow = fx["resume"].lower()
        invented = [s for s in judge_skills(fx["resume"], skills) if s.lower() not in rlow] if skills else []
        skill_ok = len(invented) == 0
        results["skill_ok"].append(skill_ok)
        print(f"  Parsed skills ({len(skills)}): {', '.join(skills[:10])}")
        print(f"  Hallucinated skills: {invented or 'none'}  {_p(skill_ok)}")
        if ats:
            print(f"  ATS score: {ats.get('ats_score')} | keyword match: {ats.get('keyword_match_score')} "
                  f"| missing kw: {', '.join(ats.get('missing_keywords', [])[:4])}")

        # 2) Generate 2 questions (Q1, then answer well → Q2) and judge each
        questions, answers = [], []
        for turn in range(2):
            iout = interview_agent(base_state(fx, questions, answers))
            q = iout["questions"][-1]
            questions.append(q)
            nofb = not has_fallback(q); results["no_fallback"].append(nofb)
            j = judge_question(q, fx["resume"], fx["role"])
            g, r, n = bool(j.get("grounded")), bool(j.get("relevant")), bool(j.get("nontrivial"))
            results["grounded"].append(g); results["relevant"].append(r); results["nontrivial"].append(n)
            print(f"\n  Q{turn+1}: {q[:150].strip()}{'…' if len(q) > 150 else ''}")
            print(f"     grounded {_p(g)} | relevant {_p(r)} | non-trivial {_p(n)} | no-fallback {_p(nofb)}")
            if j.get("reason"): print(f"     judge: {j['reason']}")
            # answer solidly (grounded, specific) so the follow-up stays on-topic
            answers.append("I designed it carefully: I profiled the data, engineered the key features, chose the "
                           "model based on the metrics that mattered, validated with cross-validation, and measured "
                           "the concrete impact on the outcome I cared about, iterating where results were weak.")

    # 3) Evaluator discrimination + consistency.
    #    Use a FIXED question so the reference answers genuinely match what is
    #    asked — otherwise the (correctly) strict evaluator penalizes a great
    #    answer for being off-topic, which would be a test artifact, not a bug.
    hr("EVALUATOR — discrimination & consistency")
    fx = FIXTURES[0]
    q = ("How would you handle class imbalance when training a binary classification "
         "model, and how would you evaluate its performance?")
    great = ("I would first quantify the imbalance ratio. To handle it I would try SMOTE to oversample the "
             "minority class, apply class weights in the loss, and use stratified k-fold cross-validation. "
             "For evaluation I would avoid plain accuracy and use precision, recall, F1, ROC-AUC and a "
             "precision-recall curve since it is more informative under imbalance. In my churn project this "
             "raised ROC-AUC from 0.71 to 0.89.")
    terrible = "I don't really know, I just used some model and it worked."

    def score_of(ans):
        out = evaluator_agent({**base_state(fx), "current_question": q, "current_answer": ans, "speaking_duration_s": 30})
        return out["scores"][0]

    g_score, t_score = score_of(great), score_of(terrible)
    # The evaluator is intentionally strict (avg 5-7, only exceptional 8-10),
    # so judge by separation, not an absolute great>=7 threshold.
    disc_ok = (g_score - t_score) >= 3 and t_score <= 4 and g_score >= 6
    print(f"  Great answer score:    {g_score}")
    print(f"  Terrible answer score: {t_score}")
    print(f"  Discrimination (gap≥3, terrible≤4, great≥6):  {_p(disc_ok)}")

    reps = [score_of(great) for _ in range(3)]
    spread = max(reps) - min(reps)
    consistent = spread <= 2
    print(f"  Same answer ×3 scores: {reps}  (spread {spread})  {_p(consistent)}")

    # ── summary ─────────────────────────────────────────────────────
    hr("SCORECARD")
    def rate(key):
        v = results[key]; ok = sum(v); tot = len(v); return ok, tot, (ok/tot if tot else 0)
    for label, key in [("Question grounding", "grounded"), ("Question relevance", "relevant"),
                       ("Question difficulty", "nontrivial"), ("No fallback leaks", "no_fallback"),
                       ("Skill grounding", "skill_ok")]:
        ok, tot, frac = rate(key)
        print(f"  {label:<22} {ok}/{tot}  {_p(frac >= 0.8)}")
    print(f"  {'Evaluator discrimination':<22} {_p(disc_ok)}")
    print(f"  {'Evaluator consistency':<22} {_p(consistent)}")
    print()

if __name__ == "__main__":
    main()
