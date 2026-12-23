from evals.evaluators import score_whole_task
from evals.executors import multi_turn_with_mocks
from evals.run_evals import load_dataset, run_evals

run_evals(
    group_name="agent-multiturn",
    data=load_dataset("agent_multiturn"),
    executor=multi_turn_with_mocks,
    evaluators={"whole_task": score_whole_task},
)
