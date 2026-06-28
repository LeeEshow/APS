import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';

// 初始化 MCP Server 實例
const server = new Server(
  {
    name: 'scheduling-mcp-server',
    version: '1.0.0',
  },
  {
    capabilities: {
      tools: {},
    },
  }
);

// 註冊可用工具清單
server.setRequestHandler(ListToolsRequestSchema, async () => {
  return {
    tools: [
      {
        name: 'get_calendar_blocks',
        description: '取得指定產線與時間範圍的排程區塊資料',
        inputSchema: {
          type: 'object',
          properties: {
            weekStart: { type: 'string', description: '週起始日 (YYYY-MM-DD)' },
            weekEnd: { type: 'string', description: '週結束日 (YYYY-MM-DD)' },
            lineIds: { type: 'array', items: { type: 'string' }, description: '特定產線 ID 清單，未傳代表全部' },
          },
          required: ['weekStart', 'weekEnd'],
        },
      },
      {
        name: 'create_manual_block',
        description: '手動在週曆上插入排程區塊（如保養、調機、手動指定生產等）',
        inputSchema: {
          type: 'object',
          properties: {
            lineId: { type: 'string', description: '產線 ID' },
            type: { type: 'string', enum: ['Production', 'Maintenance', 'Training', 'Downtime', 'Setup', 'Custom'], description: '事件類型' },
            startAt: { type: 'string', description: '開始時間 (ISO-8601 或 YYYY-MM-DDTHH:mm:ss)' },
            endAt: { type: 'string', description: '結束時間。非 Production 類型時必填' },
            bomId: { type: 'string', description: '成品料號。type 為 Production 時必填' },
            qty: { type: 'number', description: '生產數量。type 為 Production 時必填' },
            title: { type: 'string', description: '區塊標題' },
            note: { type: 'string', description: '備註說明' },
            locked: { type: 'boolean', description: '是否立即鎖定，預設為 true' },
            lockReason: { type: 'string', description: '鎖定原因' }
          },
          required: ['lineId', 'type', 'startAt', 'title']
        }
      },
      {
        name: 'toggle_block_lock',
        description: '鎖定或解鎖指定的排程工單或手動區塊',
        inputSchema: {
          type: 'object',
          properties: {
            blockId: { type: 'string', description: '區塊 ID' },
            locked: { type: 'boolean', description: '鎖定狀態 (true=鎖定, false=解鎖)' },
            lockReason: { type: 'string', description: '鎖定原因' }
          },
          required: ['blockId', 'locked']
        }
      },
      {
        name: 'run_scheduler',
        description: '啟動自動排程引擎，重新規劃未鎖定區段',
        inputSchema: {
          type: 'object',
          properties: {
            startDate: { type: 'string', description: '排程起始日 (YYYY-MM-DD)' },
            endDate: { type: 'string', description: '排程結束日 (YYYY-MM-DD)' },
            lineIds: { type: 'array', items: { type: 'string' }, description: '參與排程的產線清單' },
            qualityLevel: { type: 'string', enum: ['Fast', 'Standard', 'Deep'], description: '排程品質等級，預設 Standard' },
            safetyStockPolicy: { type: 'string', enum: ['ReplenishIfCapacity', 'AlwaysReplenish', 'Skip'], description: '安全庫存補產策略' }
          },
          required: ['startDate', 'endDate']
        }
      },
      {
        name: 'get_schedule_alerts',
        description: '取得目前排程的品質指標報告與欠料/達交警示列表',
        inputSchema: {
          type: 'object',
          properties: {}
        }
      }
    ],
  };
});

// 處理工具呼叫邏輯
server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;
  
  // 注意：MCP Stdio 伺服器中，一般偵錯日誌必須輸出到 console.error，才不會干擾標準輸出的協定串流
  console.error(`MCP Server received tool call: ${name}`, args);

  try {
    switch (name) {
      case 'get_calendar_blocks':
        return {
          content: [{ type: 'text', text: JSON.stringify({ success: true, data: [] }) }]
        };
      case 'create_manual_block':
        return {
          content: [{ type: 'text', text: JSON.stringify({ success: true, message: 'Block created successfully' }) }]
        };
      case 'toggle_block_lock':
        return {
          content: [{ type: 'text', text: JSON.stringify({ success: true, message: `Block lock status updated to ${args?.locked}` }) }]
        };
      case 'run_scheduler':
        return {
          content: [{ type: 'text', text: JSON.stringify({ success: true, jobId: 'job-mock-001', message: 'Scheduling job queued' }) }]
        };
      case 'get_schedule_alerts':
        return {
          content: [{ type: 'text', text: JSON.stringify({ success: true, alerts: [] }) }]
        };
      default:
        throw new Error(`Unsupported tool: ${name}`);
    }
  } catch (error: any) {
    console.error(`Error executing tool ${name}:`, error);
    return {
      isError: true,
      content: [{ type: 'text', text: error.message || 'Unknown error occurred' }]
    };
  }
});

// 連接至 Stdio 傳輸管道
async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error('Scheduling MCP Server successfully running on stdio');
}

main().catch((error) => {
  console.error('Fatal error in main():', error);
  process.exit(1);
});
