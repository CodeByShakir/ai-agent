from agent.tools.date_time import date_time_tool
from agent.tools.dice import dice_tool
from agent.tools.files import (
    append_file_tool,
    delete_file_tool,
    list_files_tool,
    read_file_tool,
    write_file_tool,
)
from agent.tools.tool import Tool
from agent.tools.weather import weather_tool
from agent.tools.web import read_page_tool, web_search_tool

# All the tools the agent can use, by name.
TOOLS: dict[str, Tool] = {
    tool.name: tool
    for tool in [
        date_time_tool,
        dice_tool,
        weather_tool,
        list_files_tool,
        read_file_tool,
        write_file_tool,
        append_file_tool,
        delete_file_tool,
        web_search_tool,
        read_page_tool,
    ]
}
