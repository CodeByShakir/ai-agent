from agent.tools.date_time import date_time_tool
from agent.tools.dice import dice_tool
from agent.tools.tool import Tool
from agent.tools.weather import weather_tool

TOOLS: dict[str, Tool] = {
    tool.name: tool for tool in [date_time_tool, dice_tool, weather_tool]
}
