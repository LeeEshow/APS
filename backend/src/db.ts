import Database from 'better-sqlite3';
import path from 'path';
import fs from 'fs';

const dbPath = path.resolve(__dirname, '../scheduling.db');
export const db = new Database(dbPath, { verbose: console.log });

// 啟用外鍵約束
db.pragma('foreign_keys = ON');
// 啟用 WAL 模式以提升併發效能並防止鎖定
db.pragma('journal_mode = WAL');

console.log(`SQLite database opened at: ${dbPath}`);

// 自動執行 schema 建表
function initDatabase() {
    const tableExists = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='material_master'").get();
    if (!tableExists) {
        console.log('Table "material_master" not found. Initializing database schema...');
        const pathsToTry = [
            path.resolve(__dirname, './db/schema.sql'),       // ts-node 模式
            path.resolve(__dirname, '../src/db/schema.sql'),  // dist/ 執行模式
            path.resolve(process.cwd(), 'src/db/schema.sql')  // 專案根目錄模式
        ];
        
        let schemaPath = '';
        for (const p of pathsToTry) {
            if (fs.existsSync(p)) {
                schemaPath = p;
                break;
            }
        }

        if (schemaPath) {
            console.log(`Loading schema from: ${schemaPath}`);
            const schemaSql = fs.readFileSync(schemaPath, 'utf8');
            db.exec(schemaSql);
            console.log('Database schema initialized successfully.');
        } else {
            console.error(`Schema file not found. Tried paths: ${JSON.stringify(pathsToTry)}`);
        }
    } else {
        console.log('Database schema already exists. Checking migrations...');
        // 自動遷移：檢查 so_line_item 是否包含 deadline_at 欄位
        try {
            const columns = db.pragma('table_info(so_line_item)') as any[];
            const hasDeadline = columns.some(c => c.name === 'deadline_at');
            if (!hasDeadline) {
                console.log('Migrating: Adding "deadline_at" column to "so_line_item" table...');
                db.exec("ALTER TABLE so_line_item ADD COLUMN deadline_at TEXT NOT NULL DEFAULT '2026-05-16T23:59:59.000Z'");
                console.log('Migration completed: "deadline_at" column added successfully.');
            }
        } catch (migrationError: any) {
            console.error('Migration failed for so_line_item:', migrationError);
        }

        // 自動遷移：檢查 schedule_plan 是否包含 execution_log 欄位
        try {
            const columns = db.pragma('table_info(schedule_plan)') as any[];
            const hasLog = columns.some(c => c.name === 'execution_log');
            if (!hasLog) {
                console.log('Migrating: Adding "execution_log" column to "schedule_plan" table...');
                db.exec("ALTER TABLE schedule_plan ADD COLUMN execution_log TEXT");
                console.log('Migration completed: "execution_log" column added successfully.');
            }
        } catch (migrationError: any) {
            console.error('Migration failed for schedule_plan:', migrationError);
        }
    }
}

initDatabase();
