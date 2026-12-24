import React, { useMemo, useState } from 'react';
import {
  Search,
  FileSpreadsheet,
  DollarSign,
  FolderKanban,
  AlertCircle,
  BookOpen,
  ListTree,
  Receipt,
  Landmark,
  Scale,
  Wallet,
  Printer,
  Shield,
  Coins,
  PieChart,
  TrendingUp,
  TrendingDown,
} from 'lucide-react';

interface Props {
  onNavigate: (tab: string) => void;
}

export const InstitutionsAccountMenu: React.FC<Props> = ({ onNavigate }) => {
  const [filter, setFilter] = useState('');
  const sections = [
    {
      title: 'Fee Management & Vouchers',
      cols: [
        [
          { label: 'Define Fee', icon: FileSpreadsheet, target: 'define-fee' },
          { label: 'Set/Print Fee Bill', icon: DollarSign, target: 'make-fee-bill' },
          { label: 'Fee Collection', icon: FolderKanban, target: 'fee-collection' },
        ],
        [
          { label: 'Fee Defaulters', icon: AlertCircle, target: 'fee-defaulters' },
          { label: 'Fee Register', icon: BookOpen, target: 'fee-register' },
        ],
        [
          { label: 'Set Chart of Accounts', icon: ListTree, target: 'fee-register' },
          { label: 'Voucher Input', icon: Receipt, target: 'fee-register' },
          { label: 'Bank Book/Cash in Hand', icon: Landmark, target: 'fee-register' },
        ],
      ],
    },
    {
      title: 'Ledgers, Payroll & Security',
      cols: [
        [
          { label: 'Ledger Book', icon: BookOpen, target: 'fee-register' },
          { label: 'Trial Balance', icon: Scale, target: 'fee-register' },
          { label: 'Simple Trial Balance', icon: Scale, target: 'fee-register' },
        ],
        [
          { label: '1. Salary Statement / Pay Slip', icon: Wallet, target: 'staff' },
          { label: '2. Salary Statement / Pay Slip', icon: Wallet, target: 'staff' },
          { label: 'Print Salary Envelop', icon: Printer, target: 'staff' },
        ],
        [
          { label: 'Bank Account Holder', icon: Landmark, target: 'define-form-fields' },
          { label: 'Staff Security', icon: Shield, target: 'staff' },
          { label: 'Pocket Money', icon: Coins, target: 'fee-register' },
        ],
      ],
    },
    {
      title: 'Budgeting',
      cols: [
        [{ label: 'Budget Input', icon: PieChart, target: 'fee-register' }],
        [{ label: 'Budget VS Actual', icon: PieChart, target: 'fee-register' }],
        [],
      ],
    },
    {
      title: 'New — Income & Expenditure',
      cols: [
        [
          { label: 'Income heads', icon: TrendingUp, target: 'fee-register' },
          { label: 'Income', icon: TrendingUp, target: 'fee-register' },
        ],
        [
          { label: 'Expenditure heads', icon: TrendingDown, target: 'fee-register' },
          { label: 'Expenditure', icon: TrendingDown, target: 'fee-register' },
        ],
        [
          { label: 'Ledger Book', icon: BookOpen, target: 'fee-register' },
          { label: 'Trial Balance', icon: Scale, target: 'fee-register' },
        ],
      ],
    },
  ];

  const q = filter.trim().toLowerCase();
  const filteredSections = useMemo(() => {
    if (!q) return sections;
    return sections
      .map((sec) => ({
        ...sec,
        cols: sec.cols.map((col) => col.filter((item) => item.label.toLowerCase().includes(q))),
      }))
      .filter((sec) => sec.cols.some((col) => col.length > 0));
  }, [q]);

  return (
    <div className="space-y-5 max-w-[1500px] mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Institution's Account — Module Directory</h1>
          <p className="text-xs text-slate-500">
            Manage fee structures, challans, collections, ledgers, budgeting, and staff payroll.
          </p>
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter accounting modules..."
            className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
          />
        </div>
      </div>

      {filteredSections.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-500">
          No accounting modules match &ldquo;{filter}&rdquo;.
        </div>
      ) : (
        <div className="space-y-4">
          {filteredSections.map((sec) => (
            <div key={sec.title} className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-400 px-2 pb-2 mb-2 border-b border-slate-100">
                {sec.title}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {sec.cols.map((col, cIdx) => (
                  <div key={cIdx} className="space-y-1">
                    {col.map((item) => {
                      const Icon = item.icon;
                      return (
                        <button
                          key={item.label}
                          onClick={() => {
                            if (item.target === 'make-fee-bill') {
                              window.api.openFeeBillWindow();
                              return;
                            }
                            if (item.target === 'fee-collection') {
                              window.api.openModuleWindow({ mode: 'feecollection', title: 'Fee Collection' });
                              return;
                            }
                            if (item.target === 'fee-defaulters') {
                              window.api.openModuleWindow({ mode: 'feedefaulters', title: 'FEE DEFAULTERS' });
                              return;
                            }
                            if (item.target === 'fee-register') {
                              window.api.openModuleWindow({ mode: 'feeregister', title: 'FEE REGISTER' });
                              return;
                            }
                            onNavigate(item.target);
                          }}
                          className="w-full flex items-center gap-3 px-3 py-2 rounded-xl text-sm text-slate-700 hover:bg-blue-50 hover:text-blue-700 transition text-left font-medium"
                        >
                          <Icon className="w-4 h-4 text-blue-600 shrink-0" />
                          <span>{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
