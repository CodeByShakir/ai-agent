import random

from pydantic import BaseModel, Field

from agent.tools.tool import Tool


class DiceArgs(BaseModel):
    sides: int = Field(ge=2, description="How many sides the die has, e.g. 6 or 20")


def roll_dice(args: DiceArgs) -> str:
    return str(random.randint(1, args.sides))


dice_tool = Tool(
    name="roll_dice",
    description="Roll a die and return the number it lands on",
    args=DiceArgs,
    execute=roll_dice,
)
