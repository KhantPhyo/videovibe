import asyncio
import httpx
from mcp.server.models import InitializationOptions
from mcp.server import Notification, Server
from mcp.server.stdio import stdio_server
import mcp.types as types
from pydantic import AnyUrl

# Base URL for the VideoVibe FastAPI
BASE_URL = "http://localhost:8000/api/v1"

server = Server("videovibe-mcp-server")

@server.list_tools()
async def handle_list_tools() -> list[types.Tool]:
    """List available tools for interacting with VideoVibe."""
    return [
        types.Tool(
            name="list_media",
            description="List all uploaded media assets (videos, audio).",
            input_schema={
                "type": "object",
                "properties": {},
            },
        ),
        types.Tool(
            name="generate_subtitles",
            description="Generate English subtitles for a video asset using WhisperX.",
            input_schema={
                "type": "object",
                "properties": {
                    "asset_id": {"type": "string", "description": "The ID of the video asset."},
                },
                "required": ["asset_id"],
            },
        ),
        types.Tool(
            name="translate_subtitles",
            description="Translate English subtitles of an asset into Myanmar language using Qwen LLM.",
            input_schema={
                "type": "object",
                "properties": {
                    "asset_id": {"type": "string", "description": "The ID of the video asset."},
                },
                "required": ["asset_id"],
            },
        ),
        types.Tool(
            name="render_video",
            description="Render the current timeline (simplified for MCP).",
            input_schema={
                "type": "object",
                "properties": {
                    "asset_id": {"type": "string", "description": "The primary video asset ID to render."},
                },
                "required": ["asset_id"],
            },
        ),
        types.Tool(
            name="get_render_status",
            description="Check the status of a rendering job.",
            input_schema={
                "type": "object",
                "properties": {
                    "job_id": {"type": "string", "description": "The ID of the render job."},
                },
                "required": ["job_id"],
            },
        ),
    ]

@server.call_tool()
async def handle_call_tool(
    name: str, arguments: dict | None
) -> list[types.TextContent | types.ImageContent | types.EmbeddedResource]:
    async with httpx.AsyncClient(timeout=30.0) as client:
        try:
            if name == "list_media":
                response = await client.get(f"{BASE_URL}/media/")
                return [types.TextContent(type="text", text=str(response.json()))]

            elif name == "generate_subtitles":
                asset_id = arguments["asset_id"]
                response = await client.post(f"{BASE_URL}/subtitles/generate/{asset_id}")
                return [types.TextContent(type="text", text=str(response.json()))]

            elif name == "translate_subtitles":
                asset_id = arguments["asset_id"]
                response = await client.post(f"{BASE_URL}/subtitles/translate/{asset_id}")
                return [types.TextContent(type="text", text=str(response.json()))]

            elif name == "render_video":
                asset_id = arguments["asset_id"]
                # Build a simple timeline payload for rendering one clip
                payload = {
                    "project_id": "mcp-export",
                    "timeline_json": {
                        "tracks": [
                            {
                                "id": "v1",
                                "type": "video",
                                "clips": [
                                    {
                                        "id": f"clip-{asset_id[:6]}",
                                        "assetId": asset_id,
                                        "type": "video",
                                        "startTime": 0,
                                        "duration": 60, # Mock duration, backend handles it
                                        "sourceStart": 0,
                                        "trackId": "v1",
                                        "properties": {"scale": 1.0, "opacity": 1.0, "volume": 1.0}
                                    }
                                ]
                            }
                        ]
                    }
                }
                response = await client.post(f"{BASE_URL}/render/", json=payload)
                return [types.TextContent(type="text", text=str(response.json()))]

            elif name == "get_render_status":
                job_id = arguments["job_id"]
                response = await client.get(f"{BASE_URL}/render/{job_id}")
                return [types.TextContent(type="text", text=str(response.json()))]

            else:
                raise ValueError(f"Unknown tool: {name}")

        except Exception as e:
            return [types.TextContent(type="text", text=f"Error: {str(e)}")]

async def main():
    # Run the server using stdin/stdout streams
    async with stdio_server() as (read_stream, write_stream):
        await server.run(
            read_stream,
            write_stream,
            InitializationOptions(
                server_name="videovibe-mcp-server",
                server_version="0.1.0",
                capabilities=server.get_capabilities(
                    notification_options=Notification(),
                    experimental_capabilities={},
                ),
            ),
        )

if __name__ == "__main__":
    asyncio.run(main())
