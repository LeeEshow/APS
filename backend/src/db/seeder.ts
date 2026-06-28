import { db } from '../db';

export function seedDatabase() {
    const rowCount = db.prepare('SELECT COUNT(*) as count FROM production_line').get() as { count: number };
    
    if (rowCount.count > 0) {
        console.log('Database already seeded. Skipping seeder.');
        return;
    }

    console.log('Seeding database with minimal mock data (lines & maintenance only)...');

    const insertLine = db.prepare(`
        INSERT INTO production_line (line_id, line_name, line_type, display_color, daily_available_hours, setup_time_min, min_lot_size, flexibility_pct)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const insertMaintenance = db.prepare(`
        INSERT INTO production_line_maintenance (line_id, maintenance_type, recurrence, day_of_week, start_time, duration_min, effective_date)
        VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    const seedTransaction = db.transaction(() => {
        // 僅植入 2–3 條產線基本資料與對應保養時段樣本
        insertLine.run('LINE-01', '產線 1', 'ASSEMBLY', '#5c7c99', 24.00, 30, 10, 10.00);
        insertLine.run('LINE-02', '產線 2', 'ASSEMBLY', '#995c5c', 24.00, 30, 10, 10.00);
        insertLine.run('LINE-03', '產線 3', 'ASSEMBLY', '#5c995c', 16.00, 30, 10, 5.00);

        // LINE-03 每週六上午進行 4 小時保養
        insertMaintenance.run('LINE-03', 'PERIODIC', 'WEEKLY', 6, '08:00:00', 240, '2026-05-16');
    });

    seedTransaction();
    console.log('Database successfully seeded with minimal mock data!');
}
