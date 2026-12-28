import json
import urllib.parse
import urllib.request

from agent.tools.tool import Tool
from pydantic import BaseModel, Field

WMO_CONDITIONS = {
    0: "Clear sky",
    1: "Mainly clear",
    2: "Partly cloudy",
    3: "Overcast",
    45: "Fog",
    48: "Depositing rime fog",
    51: "Light drizzle",
    53: "Moderate drizzle",
    55: "Dense drizzle",
    56: "Light freezing drizzle",
    57: "Dense freezing drizzle",
    61: "Slight rain",
    63: "Moderate rain",
    65: "Heavy rain",
    66: "Light freezing rain",
    67: "Heavy freezing rain",
    71: "Slight snow",
    73: "Moderate snow",
    75: "Heavy snow",
    77: "Snow grains",
    80: "Slight rain showers",
    81: "Moderate rain showers",
    82: "Violent rain showers",
    85: "Slight snow showers",
    86: "Heavy snow showers",
    95: "Thunderstorm",
    96: "Thunderstorm with slight hail",
    99: "Thunderstorm with heavy hail",
}


class WeatherArgs(BaseModel):
    city: str = Field(
        min_length=1,
        description="City name to check the weather for, e.g. 'Karachi' or 'London'",
    )


def _fetch_json(url: str) -> dict:
    req = urllib.request.Request(url, headers={"User-Agent": "TaskPilotAgent/1.0"})
    with urllib.request.urlopen(req, timeout=10) as resp:
        return json.loads(resp.read().decode("utf-8"))


def get_weather(args: WeatherArgs) -> str:
    query = urllib.parse.urlencode(
        {"name": args.city.strip(), "count": 1, "language": "en", "format": "json"}
    )
    geo = _fetch_json(f"https://geocoding-api.open-meteo.com/v1/search?{query}")
    results = geo.get("results") or []
    if not results:
        return f"Could not find location: {args.city}"

    place = results[0]
    lat = place["latitude"]
    lon = place["longitude"]
    label = ", ".join(
        part for part in [place.get("name"), place.get("country")] if part
    )

    weather_query = urllib.parse.urlencode(
        {
            "latitude": lat,
            "longitude": lon,
            "current": "temperature_2m,relative_humidity_2m,wind_speed_10m,weather_code",
        }
    )
    forecast = _fetch_json(f"https://api.open-meteo.com/v1/forecast?{weather_query}")
    current = forecast["current"]

    temp = current["temperature_2m"]
    humidity = current["relative_humidity_2m"]
    wind = current["wind_speed_10m"]
    condition = WMO_CONDITIONS.get(
        current["weather_code"], f"Code {current['weather_code']}"
    )

    return f"{label}: {temp}°C, {condition}, humidity {humidity}%, wind {wind} km/h"


weather_tool = Tool(
    name="get_weather",
    description="Get the current live weather for a city",
    args=WeatherArgs,
    execute=get_weather,
)
