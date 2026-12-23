"""Voice-friendly problems for the Problem Solving interview."""
import random
from backend.agents.adaptive_logic import select_probe


PROBLEMS = {
    "easy": (
        "Given a list of order IDs, detect whether any ID appears twice.",
        "Given a string, find the first character that occurs exactly once.",
        "Given two sorted arrays, merge them into one sorted array.",
        "Given daily prices, find the largest profit from buying once and selling later, or zero if none is possible.",
        "Given an array of integers, move all zeros to the end in place while preserving the order of other values.",
        "Given a sorted list of timestamps, find the first index at or after a target time.",
        "Given two strings, determine whether they contain the same characters with the same frequencies.",
        "Given a list of integers, find two distinct indices whose values sum to a target.",
        "Given a string of opening and closing parentheses, determine whether it is balanced.",
        "Given a singly linked list, reverse it without allocating new nodes.",
    ),
    "medium": (
        "Given a list of product IDs, return the k most frequent IDs, breaking ties by smaller ID.",
        "Given a string, find the length of its longest substring without repeated characters.",
        "Given a list of overlapping delivery windows, merge them into disjoint intervals.",
        "Given a grid of land and water, count islands connected horizontally or vertically.",
        "Given an unsorted array of integers, find the length of the longest consecutive sequence in linear time.",
        "Given a list of task dependencies, determine whether every task can be completed.",
        "Given an array containing positive and negative integers, count contiguous subarrays with a specified sum.",
        "Given a binary tree, return its node values grouped by depth.",
        "Given a list of positive coin denominations with unlimited supply, find the fewest coins needed to make a target amount.",
        "Given daily temperatures, find how many days each day must wait for a warmer temperature, or zero if none exists.",
    ),
    "hard": (
        "Given a stream of numbers, maintain the exact median after each insertion in logarithmic time per update.",
        "Given two sorted arrays of different sizes, find their combined median in logarithmic time.",
        "Given a list of prices, find the maximum in every window of size k in linear total time.",
        "Given a string and a pattern, find the shortest substring containing every pattern character with its required frequency.",
        "Given a histogram of unit-width bars, find the largest rectangle under it in linear time.",
        "Given a grid of obstacles, find the shortest four-directional path between two cells if you may remove up to k obstacles.",
        "Given an unsorted integer array, find the smallest missing positive integer in linear time with constant extra space.",
        "Given a list of building heights, calculate the volume of trapped rainwater in linear time using constant extra space.",
        "Given weighted jobs with start and end times, find the maximum total weight of non-overlapping jobs in O of n log n time.",
        "Given a dictionary and two words, find all shortest transformations changing one letter at a time using only dictionary words.",
    ),
}


GREETING = "Welcome! Let's start with a problem. "
PROMPTS = (
    "How would you solve it, and what is the time complexity?",
    "Can you walk through your algorithm on a small example, including an edge case?",
    "What are the time and space costs of your solution, and why?",
)


def dsa_question(state, difficulty):
    history = state.get("questions", [])
    depth = state.get("depth_level", 0)
    if history and depth:
        # Only follow up on known problems, including when resuming older sessions.
        for pool in PROBLEMS.values():
            for problem in pool:
                if problem in history[-1]:
                    return select_probe(state, f"{problem} {PROMPTS[1]}", f"{problem} {PROMPTS[2]}")

    pool = PROBLEMS[difficulty]
    unused = [p for p in pool if not any(p in q for q in history)]
    problem = random.choice(unused or pool)
    greeting = GREETING if not history else ""
    return f"{greeting}{problem} {PROMPTS[0]}"
