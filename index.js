#!/usr/bin/env node

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import fs from "fs/promises";
import path from "path";
import { createRequire } from "module";
import { PDFParse } from "pdf-parse";
import mammoth from "mammoth";
import xlsx from "xlsx";

const server = new Server({
  name: "document-parser",
  version: "1.0.0",
}, {
  capabilities: { tools: {} },
});

server.setRequestHandler(ListToolsRequestSchema, async () => {
  return {
    tools: [{
      name: "parse_document",
      description: "Extract text/markdown from PDF, DOCX, or Excel files",
      inputSchema: {
        type: "object",
        properties: {
          path: { 
            type: "string", 
            description: "Absolute path to the file (e.g., /Users/name/document.pdf)" 
          }
        },
        required: ["path"]
      }
    }]
  };
});

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { path: filePath } = request.params.arguments;
  
  if (!filePath) {
    throw new Error("File path is required");
  }

  try {
    const buffer = await fs.readFile(filePath);
    const extension = path.extname(filePath).toLowerCase();
    let content = "";
    let format = "";

    switch (extension) {
      case '.pdf':
        const parser = new PDFParse({ data: buffer });
        const result = await parser.getText();
        content = result.text;
        format = "PDF";
        await parser.destroy();
        break;
        
      case '.docx':
        const docxResult = await mammoth.extractRawText({ buffer });
        content = docxResult.value;
        format = "DOCX";
        break;
        
      case '.xlsx':
      case '.xls':
        const workbook = xlsx.read(buffer, { type: 'buffer' });
        content = "";
        
        for (const sheetName of workbook.SheetNames) {
          const sheet = workbook.Sheets[sheetName];
          const csvData = xlsx.utils.sheet_to_csv(sheet);
          content += `## Sheet: ${sheetName}\n\`\`\`csv\n${csvData}\n\`\`\`\n\n`;
        }
        format = "Excel";
        break;
        
      default:
        throw new Error(`Unsupported file format: ${extension}. Supported formats: PDF, DOCX, XLS, XLSX`);
    }

    return {
      content: [{ 
        type: "text", 
        text: `# ${format} Document: ${path.basename(filePath)}\n\n${content}` 
      }]
    };
    
  } catch (error) {
    throw new Error(`Failed to parse document: ${error.message}`);
  }
});

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch(console.error);
