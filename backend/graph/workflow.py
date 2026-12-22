from time import monotonic
from langgraph.errors import GraphRecursionError
from backend.tools.llm import InterviewError
from backend.tools.logger import log_event
from langgraph.graph import StateGraph, END, START
from backend.graph.state import State
from backend.agents.resume_agent    import resume_agent
from backend.agents.interview_agent import interview_agent
from backend.agents.evaluator_agent import evaluator_agent
from backend.agents.learning_agent  import learning_agent
from backend.agents.planner_agent   import planner_router


def guarded(agent):
    def run(state):
        start = monotonic()
        try:
            result = agent(state)
            if agent is resume_agent:
                if not result.get("skills"):
                    raise InterviewError("missing_skills", "No usable resume skills were returned. Please retry.")
                result["resume_attempted"] = True
            return result
        except InterviewError as exc:
            error = exc
        except Exception as exc:
            log_event("agent_exception", agent=agent.__name__, error_type=type(exc).__name__)
            error = InterviewError("agent_error", "Interview processing failed. Please try again.", 500)
        finally:
            log_event("agent_finished", agent=agent.__name__, elapsed_ms=round((monotonic()-start)*1000))
        log_event("agent_failure", agent=agent.__name__, code=error.code, status=error.status)
        return {"failure": {"agent": agent.__name__, "status": error.status, "code": error.code,
                            "detail": str(error), "retry_after": error.retry_after}}
    return run


def create_graph():
    workflow = StateGraph(State)
    for agent in (resume_agent, interview_agent, evaluator_agent, learning_agent):
        workflow.add_node(agent.__name__, guarded(agent))

    workflow.add_conditional_edges(START, planner_router)

    # Every agent (except learning) routes back through the planner
    for node in ["resume_agent", "interview_agent", "evaluator_agent"]:
        workflow.add_conditional_edges(node, planner_router)

    # Learning agent is the terminal step
    workflow.add_edge("learning_agent", END)

    return workflow.compile()

graph = create_graph()

def run_graph(input_state: dict) -> dict:
    try:
        return graph.invoke(input_state, config={"recursion_limit": 8})
    except GraphRecursionError:
        log_event("graph_recursion_limit")
        raise InterviewError("graph_limit", "Interview processing could not finish. Please retry.", 500) from None
