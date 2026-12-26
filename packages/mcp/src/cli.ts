#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createServer } from "./server.js";

// stdout carries the protocol, so anything a build logs has to go to stderr.
console.log = console.info = console.debug = console.error;

const server = createServer({ cwd: process.env.MORTAR_CWD ?? process.cwd() });
await server.connect(new StdioServerTransport());
process.stderr.write("mortar MCP server ready on stdio\n");
