#!/usr/bin/env node

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { readFile } from "fs/promises";
import { existsSync } from "fs";
import { join } from "path";

/**
 * MCP Server that provides a tool to search for keywords within files
 */
class FileSearchServer {
  constructor() {
    this.server = new Server(
      {
        name: "file-search-server",
        version: "1.0.0",
      },
      {
        capabilities: {
          tools: {},
        },
      }
    );

    this.setupToolHandlers();
    this.setupErrorHandling();
  }

  setupToolHandlers() {
    // List available tools
    this.server.setRequestHandler(ListToolsRequestSchema, async () => {
      return {
        tools: [
          {
            name: "search_keyword",
            description:
              "Searches for a specified keyword within a file. Returns line numbers and matching lines.",
            inputSchema: {
              type: "object",
              properties: {
                keyword: {
                  type: "string",
                  description: "The keyword or text to search for in the file",
                },
                filePath: {
                  type: "string",
                  description:
                    "The path to the file to search in (relative or absolute)",
                },
              },
              required: ["keyword", "filePath"],
            },
          },
        ],
      };
    });

    // Handle tool execution
    this.server.setRequestHandler(CallToolRequestSchema, async (request) => {
      const { name, arguments: args } = request.params;

      if (name === "search_keyword") {
        return await this.handleSearchKeyword(args);
      }

      throw new Error(`Unknown tool: ${name}`);
    });
  }

  async handleSearchKeyword(args) {
    try {
      const { keyword, filePath } = args;

      if (!keyword || typeof keyword !== "string") {
        throw new Error("keyword parameter is required and must be a string");
      }

      if (!filePath || typeof filePath !== "string") {
        throw new Error("filePath parameter is required and must be a string");
      }

      // Resolve file path (handle both relative and absolute paths)
      const resolvedPath = join(process.cwd(), filePath);

      // Check if file exists
      if (!existsSync(resolvedPath)) {
        return {
          content: [
            {
              type: "text",
              text: `Error: File not found at path: ${resolvedPath}`,
            },
          ],
          isError: true,
        };
      }

      // Read file content
      const fileContent = await readFile(resolvedPath, "utf-8");

      // Split content into lines and search for keyword
      const lines = fileContent.split("\n");
      const matches = [];

      lines.forEach((line, index) => {
        const lineNumber = index + 1;
        // Case-sensitive search (you can change to case-insensitive if needed)
        if (line.includes(keyword)) {
          matches.push({
            lineNumber,
            line: line.trim(),
            index: line.indexOf(keyword),
          });
        }
      });

      // Format results
      let resultText = "";
      if (matches.length === 0) {
        resultText = `No occurrences of "${keyword}" found in ${filePath}`;
      } else {
        resultText = `Found ${matches.length} occurrence(s) of "${keyword}" in ${filePath}:\n\n`;
        matches.forEach(({ lineNumber, line, index }) => {
          resultText += `Line ${lineNumber}: ${line}\n`;
          // Optionally show where in the line the match is
          if (index !== -1) {
            resultText += `      ^ Found at position ${index + 1}\n`;
          }
        });
      }

      return {
        content: [
          {
            type: "text",
            text: resultText.trim(),
          },
        ],
      };
    } catch (error) {
      return {
        content: [
          {
            type: "text",
            text: `Error searching file: ${error.message}`,
          },
        ],
        isError: true,
      };
    }
  }

  setupErrorHandling() {
    this.server.onerror = (error) => {
      console.error("[MCP Error]", error);
    };

    process.on("SIGINT", async () => {
      await this.server.close();
      process.exit(0);
    });
  }

  async run() {
    const transport = new StdioServerTransport();
    await this.server.connect(transport);
    console.error("File Search MCP server running on stdio");
  }
}

// Start the server
const server = new FileSearchServer();
server.run().catch(console.error);
