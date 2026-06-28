import { useState, startTransition, ViewTransition, Suspense, lazy } from 'react';
import { AppLayout } from '@/layouts/AppLayout';
import { SchedulePage } from '@/features/schedule/SchedulePage';

const BomPage = lazy(() => import('@/features/bom/BomPage'));
const InventoryPage = lazy(() => import('@/features/inventory/InventoryPage'));
const SoPage = lazy(() => import('@/features/so/SoPage'));
const LinesPage = lazy(() => import('@/features/lines/LinesPage'));

const TAB_META: Record<string, { title: string; subtitle: string }> = {
  schedule:  { title: '排程看板',        subtitle: '管理生產排程與工單配置' },
  bom:       { title: 'BOM 物料清單',    subtitle: '管理成品與原料的用料結構' },
  inventory: { title: '即時與在途庫存',  subtitle: '查看當前庫存與預計到貨' },
  so:        { title: '出貨需求單 SO',   subtitle: '管理客戶訂單與出貨需求' },
  lines:     { title: '排程基礎設定',    subtitle: '管理生產線設定與定期保養時段' },
};

function App() {
  const [activeTab, setActiveTab] = useState('schedule');

  const handleTabChange = (tabId: string) => {
    startTransition(() => {
      setActiveTab(tabId);
    });
  };

  const renderActiveContent = () => {
    switch (activeTab) {
      case 'schedule':
        return <SchedulePage />;
      case 'bom':
        return <BomPage />;
      case 'inventory':
        return <InventoryPage />;
      case 'so':
        return <SoPage />;
      case 'lines':
        return <LinesPage />;
      default:
        return <SchedulePage />;
    }
  };

  const meta = TAB_META[activeTab];

  return (
    <AppLayout
      activeTab={activeTab}
      onTabChange={handleTabChange}
      pageTitle={meta?.title}
      pageSubtitle={meta?.subtitle}
    >
      <ViewTransition key={activeTab} enter="fade-in" exit="fade-out" default="none">
        <Suspense fallback={<div style={{ padding: '24px', color: 'var(--text-muted)' }}>載入中...</div>}>
          {renderActiveContent()}
        </Suspense>
      </ViewTransition>
    </AppLayout>
  );
}

export default App;

