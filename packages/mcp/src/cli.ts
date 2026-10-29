#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createServer } from "./server.js";

const server = createServer({ cwd: process.env.MORTAR_CWD ?? process.cwd() });
await server.connect(new StdioServerTransport());
process.stderr.write("mortar MCP server ready on stdio\n");
