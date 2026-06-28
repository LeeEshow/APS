/**
 * seed_bom_data.js
 * 建立 BOM 與物料測試資料
 * 場景：電子製造業（PCB 組裝線）
 *
 * BOM 設計：
 *   B001 工業主機板 A    CT=95秒   20種物料 (3 主IC + 17 被動)
 *   B002 嵌入式控制器 B  CT=130秒  22種物料 (4 主IC + 18 被動)
 *   B003 伺服器背板 C    CT=72秒   18種物料 (3 主IC + 15 被動)
 * 共用物料：三個 BOM 之間有 8 種共用被動元件
 */

const Database = require('better-sqlite3');
const path = require('path');

const db = new Database(path.resolve(__dirname, '../scheduling.db'));
db.pragma('foreign_keys = ON');

// ─── 清除舊資料 ──────────────────────────────────────────────────────────────
// 需依 FK 依賴順序由子件往上刪
db.pragma('foreign_keys = OFF');
db.exec(`
  DELETE FROM bom_component;
  DELETE FROM inventory WHERE material_id LIKE 'M%' OR material_id LIKE 'IC-%' OR material_id LIKE 'P-%';
  DELETE FROM material_receipt_plan WHERE material_id LIKE 'M%' OR material_id LIKE 'IC-%' OR material_id LIKE 'P-%';
  DELETE FROM bom_master;
  DELETE FROM material_master WHERE material_id LIKE 'M%' OR material_id LIKE 'IC-%' OR material_id LIKE 'P-%';
`);
db.pragma('foreign_keys = ON');

console.log('🧹 已清除舊 BOM / 物料資料');

// ─── 1. 物料主檔 ─────────────────────────────────────────────────────────────
// 主 IC (material_type = RAW，unit = PCS，lead_time 較長)
const mainICs = [
  { id: 'IC-001', name: 'Intel i7-1260P 處理器',          lead: 21, moq: 100 },
  { id: 'IC-002', name: 'Intel i5-1235U 處理器',          lead: 21, moq: 100 },
  { id: 'IC-003', name: 'Realtek RTL8125BG 網路控制器',   lead: 14, moq: 500 },
  { id: 'IC-004', name: 'Texas TMS320F28379D DSP',        lead: 28, moq: 50  },
  { id: 'IC-005', name: 'Xilinx XC7A35T FPGA',           lead: 35, moq: 20  },
  { id: 'IC-006', name: 'Renesas ISL6263 電源控制IC',     lead: 14, moq: 500 },
  { id: 'IC-007', name: 'Marvell 88SE9235 SATA控制器',    lead: 21, moq: 200 },
  { id: 'IC-008', name: 'PLX PEX8747 PCIe Switch',       lead: 28, moq: 50  },
  { id: 'IC-009', name: 'ASPEED AST2600 BMC',             lead: 21, moq: 100 },
  { id: 'IC-010', name: 'Microchip LAN9514 USB Hub',     lead: 14, moq: 300 },
];

// 被動元件 (共用 + 各 BOM 專用)
const passives = [
  // ── 共用被動元件 (8種) ──
  { id: 'P-001', name: '電阻 0402 10kΩ 1%',              lead: 5,  moq: 10000 },
  { id: 'P-002', name: '電阻 0402 100Ω 1%',              lead: 5,  moq: 10000 },
  { id: 'P-003', name: '電容 0402 100nF 16V X5R',        lead: 5,  moq: 10000 },
  { id: 'P-004', name: '電容 0603 10µF 25V X5R',         lead: 5,  moq: 5000  },
  { id: 'P-005', name: '電感 0603 10µH 1A',              lead: 7,  moq: 3000  },
  { id: 'P-006', name: '二極體 SOD-123 1N4148W',         lead: 7,  moq: 5000  },
  { id: 'P-007', name: 'TVS 二極體 DO-214AC SMAJ5.0A',  lead: 10, moq: 2000  },
  { id: 'P-008', name: '晶振 SMD 25MHz ±20ppm',         lead: 14, moq: 1000  },
  // ── B001 專用被動元件 (9種) ──
  { id: 'P-011', name: 'DDR4 SO-DIMM 記憶體模組 16GB',   lead: 14, moq: 50   },
  { id: 'P-012', name: 'NVMe M.2 固態硬碟 256GB',        lead: 14, moq: 50   },
  { id: 'P-013', name: '電容 1210 470µF 16V 鋁電解',     lead: 7,  moq: 500  },
  { id: 'P-014', name: '電阻 0805 0Ω 跨接線',           lead: 3,  moq: 5000  },
  { id: 'P-015', name: 'USB Type-C 連接器 24pin',        lead: 10, moq: 500  },
  { id: 'P-016', name: 'RJ45 連接器 8P8C with LED',     lead: 10, moq: 500  },
  { id: 'P-017', name: 'M.2 2280 連接器插槽',            lead: 14, moq: 200  },
  { id: 'P-018', name: 'PCIe x16 金手指連接器',         lead: 14, moq: 200  },
  { id: 'P-019', name: '散熱膏 導熱係數8W/mK 注射器',   lead: 7,  moq: 100  },
  // ── B002 專用被動元件 (10種) ──
  { id: 'P-021', name: '電容 0402 1µF 10V X5R',         lead: 5,  moq: 10000 },
  { id: 'P-022', name: '電阻 0402 4.7kΩ 1%',            lead: 5,  moq: 10000 },
  { id: 'P-023', name: 'MOSFET N通道 SOT-23 30V 3A',   lead: 7,  moq: 2000  },
  { id: 'P-024', name: 'EEPROM I2C 512Kbit SO-8',       lead: 10, moq: 500  },
  { id: 'P-025', name: 'CAN Bus 收發器 SN65HVD230',     lead: 14, moq: 300  },
  { id: 'P-026', name: 'RS-485 收發器 MAX485ESA',       lead: 14, moq: 300  },
  { id: 'P-027', name: 'DB9 D-Sub 連接器 母座 90°',     lead: 7,  moq: 200  },
  { id: 'P-028', name: '工業 DIN 導軌夾具塑膠外殼',     lead: 21, moq: 100  },
  { id: 'P-029', name: '電容 0805 22µF 10V X5R',        lead: 5,  moq: 3000  },
  { id: 'P-030', name: '安規電容 Y1 470pF 250VAC',      lead: 10, moq: 1000  },
  // ── B003 專用被動元件 (7種) ──
  { id: 'P-031', name: '電阻排 0402×4 33Ω 5%',         lead: 5,  moq: 5000  },
  { id: 'P-032', name: 'SFP+ 光纖插槽連接器 10G',       lead: 21, moq: 100  },
  { id: 'P-033', name: 'DDR4 ECC RDIMM 32GB',           lead: 21, moq: 20   },
  { id: 'P-034', name: '服務器背板金手指 x8 PCIe',      lead: 14, moq: 100  },
  { id: 'P-035', name: '鋁製散熱片 40×40×15mm',         lead: 7,  moq: 200  },
  { id: 'P-036', name: '電容 1206 100µF 35V 鋁電解',    lead: 7,  moq: 500  },
  { id: 'P-037', name: 'SATA 7pin 連接器 直立式',       lead: 10, moq: 500  },
];

const insertMaterial = db.prepare(`
  INSERT OR REPLACE INTO material_master
    (material_id, material_name, material_type, unit, lead_time_days, min_order_qty, description, is_active)
  VALUES (?, ?, 'RAW', 'PCS', ?, ?, ?, 1)
`);

db.transaction(() => {
  for (const ic of mainICs) {
    insertMaterial.run(ic.id, ic.name, ic.lead, ic.moq,
      `主IC - ${ic.name}`);
  }
  for (const p of passives) {
    insertMaterial.run(p.id, p.name, p.lead, p.moq,
      `被動元件 - ${p.name}`);
  }
})();

console.log(`✅ 物料主檔建立完成：${mainICs.length} 種主IC + ${passives.length} 種被動元件`);

// ─── 2. BOM 主檔 ─────────────────────────────────────────────────────────────
const insertBom = db.prepare(`
  INSERT OR REPLACE INTO bom_master
    (bom_id, bom_name, description, safety_stock_qty, min_lot_size, cycle_time_sec, unit, is_active)
  VALUES (?, ?, ?, ?, ?, ?, 'PCS', 1)
`);

db.transaction(() => {
  insertBom.run('B001', '工業主機板 A',
    '工業級 ATX 主機板，搭載 Intel 12代 i7，支援 DDR4 / NVMe，適用於邊緣運算閘道器',
    30, 50, 95);

  insertBom.run('B002', '嵌入式控制器 B',
    '嵌入式工業控制器模組，搭載 DSP + FPGA，具備 CAN Bus / RS-485 通訊介面',
    20, 30, 130);

  insertBom.run('B003', '伺服器背板 C',
    '2U 機架式伺服器背板，支援 4x PCIe x8 擴充卡位、8x SATA、2x SFP+ 光纖',
    15, 20, 72);
})();

console.log('✅ BOM 主檔建立完成：3 個 BOM');

// ─── 3. BOM 子件清單 ─────────────────────────────────────────────────────────
const insertComp = db.prepare(`
  INSERT INTO bom_component
    (bom_id, component_material_id, qty_per_unit, unit, level, is_active)
  VALUES (?, ?, ?, 'PCS', 1, 1)
`);

db.transaction(() => {
  // ════════════════════════════════════════════════════
  // B001 工業主機板 A (20 種物料)
  // CT = 95秒 / 台
  // ════════════════════════════════════════════════════
  // 主 IC (3種)
  insertComp.run('B001', 'IC-001', 1);      // Intel i7-1260P ×1
  insertComp.run('B001', 'IC-003', 1);      // Realtek RTL8125BG ×1
  insertComp.run('B001', 'IC-006', 2);      // Renesas ISL6263 ×2 (雙路供電)

  // 共用被動元件 (8種)
  insertComp.run('B001', 'P-001', 18);     // 電阻 10kΩ ×18
  insertComp.run('B001', 'P-002', 12);     // 電阻 100Ω ×12
  insertComp.run('B001', 'P-003', 20);     // 電容 100nF ×20 (去耦)
  insertComp.run('B001', 'P-004', 8);      // 電容 10µF ×8
  insertComp.run('B001', 'P-005', 6);      // 電感 10µH ×6
  insertComp.run('B001', 'P-006', 4);      // 二極體 1N4148 ×4
  insertComp.run('B001', 'P-007', 3);      // TVS 二極體 ×3
  insertComp.run('B001', 'P-008', 1);      // 晶振 25MHz ×1

  // B001 專用被動元件 (9種)
  insertComp.run('B001', 'P-011', 1);      // DDR4 SODIMM 16GB ×1
  insertComp.run('B001', 'P-012', 1);      // NVMe 256GB ×1
  insertComp.run('B001', 'P-013', 5);      // 鋁電解 470µF ×5
  insertComp.run('B001', 'P-014', 15);     // 0Ω 跨接線 ×15
  insertComp.run('B001', 'P-015', 2);      // USB Type-C ×2
  insertComp.run('B001', 'P-016', 1);      // RJ45 ×1
  insertComp.run('B001', 'P-017', 2);      // M.2 插槽 ×2
  insertComp.run('B001', 'P-018', 1);      // PCIe x16 ×1
  insertComp.run('B001', 'P-019', 1);      // 導熱膏 ×1

  // ════════════════════════════════════════════════════
  // B002 嵌入式控制器 B (22 種物料)
  // CT = 130秒 / 台
  // ════════════════════════════════════════════════════
  // 主 IC (4種)
  insertComp.run('B002', 'IC-004', 1);      // TMS320F28379D DSP ×1
  insertComp.run('B002', 'IC-005', 1);      // Xilinx XC7A35T FPGA ×1
  insertComp.run('B002', 'IC-006', 1);      // Renesas ISL6263 ×1 (與B001共用)
  insertComp.run('B002', 'IC-010', 1);      // Microchip LAN9514 USB Hub ×1

  // 共用被動元件 (8種)
  insertComp.run('B002', 'P-001', 20);     // 電阻 10kΩ ×20
  insertComp.run('B002', 'P-002', 8);      // 電阻 100Ω ×8
  insertComp.run('B002', 'P-003', 16);     // 電容 100nF ×16
  insertComp.run('B002', 'P-004', 6);      // 電容 10µF ×6
  insertComp.run('B002', 'P-005', 4);      // 電感 10µH ×4
  insertComp.run('B002', 'P-006', 5);      // 二極體 1N4148 ×5
  insertComp.run('B002', 'P-007', 6);      // TVS 二極體 ×6 (工業防護需求多)
  insertComp.run('B002', 'P-008', 2);      // 晶振 25MHz ×2 (DSP + FPGA 各一)

  // B002 專用被動元件 (10種)
  insertComp.run('B002', 'P-021', 14);     // 電容 1µF ×14
  insertComp.run('B002', 'P-022', 10);     // 電阻 4.7kΩ ×10
  insertComp.run('B002', 'P-023', 8);      // MOSFET ×8
  insertComp.run('B002', 'P-024', 1);      // EEPROM 512Kbit ×1
  insertComp.run('B002', 'P-025', 2);      // CAN Bus 收發器 ×2
  insertComp.run('B002', 'P-026', 2);      // RS-485 收發器 ×2
  insertComp.run('B002', 'P-027', 2);      // DB9 連接器 ×2
  insertComp.run('B002', 'P-028', 1);      // DIN 導軌外殼 ×1
  insertComp.run('B002', 'P-029', 12);     // 電容 22µF ×12
  insertComp.run('B002', 'P-030', 4);      // 安規電容 Y1 ×4

  // ════════════════════════════════════════════════════
  // B003 伺服器背板 C (18 種物料)
  // CT = 72秒 / 台
  // ════════════════════════════════════════════════════
  // 主 IC (3種)
  insertComp.run('B003', 'IC-007', 1);      // Marvell 88SE9235 SATA ×1
  insertComp.run('B003', 'IC-008', 1);      // PLX PEX8747 PCIe Switch ×1
  insertComp.run('B003', 'IC-009', 1);      // ASPEED AST2600 BMC ×1

  // 共用被動元件 (8種)
  insertComp.run('B003', 'P-001', 14);     // 電阻 10kΩ ×14
  insertComp.run('B003', 'P-002', 10);     // 電阻 100Ω ×10
  insertComp.run('B003', 'P-003', 18);     // 電容 100nF ×18 (大量去耦)
  insertComp.run('B003', 'P-004', 10);     // 電容 10µF ×10
  insertComp.run('B003', 'P-005', 5);      // 電感 10µH ×5
  insertComp.run('B003', 'P-006', 3);      // 二極體 1N4148 ×3
  insertComp.run('B003', 'P-007', 4);      // TVS 二極體 ×4
  insertComp.run('B003', 'P-008', 1);      // 晶振 25MHz ×1

  // B003 專用被動元件 (7種)
  insertComp.run('B003', 'P-031', 20);     // 電阻排 33Ω ×20
  insertComp.run('B003', 'P-032', 2);      // SFP+ 插槽 ×2
  insertComp.run('B003', 'P-033', 4);      // DDR4 ECC RDIMM 32GB ×4
  insertComp.run('B003', 'P-034', 4);      // PCIe x8 金手指 ×4
  insertComp.run('B003', 'P-035', 3);      // 鋁散熱片 ×3
  insertComp.run('B003', 'P-036', 6);      // 鋁電解 100µF ×6
  insertComp.run('B003', 'P-037', 8);      // SATA 7pin 連接器 ×8
})();

console.log('✅ BOM 子件清單建立完成');

// ─── 4. 驗證結果 ─────────────────────────────────────────────────────────────
const boms = db.prepare('SELECT bom_id, bom_name, cycle_time_sec, min_lot_size FROM bom_master WHERE is_active=1').all();
for (const bom of boms) {
  const comps = db.prepare(
    'SELECT COUNT(*) as cnt FROM bom_component WHERE bom_id=? AND is_active=1'
  ).get(bom.bom_id);
  const ics = db.prepare(`
    SELECT COUNT(*) as cnt FROM bom_component bc
    JOIN material_master mm ON bc.component_material_id = mm.material_id
    WHERE bc.bom_id=? AND mm.material_id LIKE 'IC-%'
  `).get(bom.bom_id);
  console.log(`  📋 ${bom.bom_id} ${bom.bom_name}`
    + ` | CT=${bom.cycle_time_sec}s`
    + ` | MinLot=${bom.min_lot_size}`
    + ` | 物料=${comps.cnt}種 (主IC=${ics.cnt}種)`);
}

const totalMat = db.prepare("SELECT COUNT(*) as cnt FROM material_master WHERE material_id LIKE 'IC-%' OR material_id LIKE 'P-%'").get();
console.log(`\n📦 物料主檔總計：${totalMat.cnt} 種`);

// 共用物料分析
const sharedMats = db.prepare(`
  SELECT component_material_id, COUNT(DISTINCT bom_id) as bom_count, GROUP_CONCAT(bom_id) as boms
  FROM bom_component
  WHERE is_active=1
  GROUP BY component_material_id
  HAVING bom_count > 1
  ORDER BY bom_count DESC
`).all();
console.log(`🔗 跨BOM共用物料：${sharedMats.length} 種`);
for (const m of sharedMats) {
  const mat = db.prepare('SELECT material_name FROM material_master WHERE material_id=?').get(m.component_material_id);
  console.log(`   ${m.component_material_id} ${mat.material_name} → 使用於 [${m.boms}]`);
}

console.log('\n🎉 BOM 測試資料建立完成！');
db.close();
