import React from 'react';

export type StageTab = 'groups' | 'resources' | 'environment' | 'camera_export';

interface TopBarProps {
  activeStageTab: StageTab | null;
  onSelectStageTab: (tab: StageTab) => void;
  showClipboard: boolean;
  onToggleClipboard: () => void;
  onQuickExportModal: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeStageTab,
  onSelectStageTab,
  showClipboard,
  onToggleClipboard,
  onQuickExportModal,
}) => {
  return (
    <header
      className="fixed top-0 left-0 right-0 z-30 flex items-center justify-between gap-8 px-6 py-3 bg-[#0B0D13] border-b border-slate-800/80"
      aria-label="Studio Top Navigation"
    >
      {/* Zone 1: Single text element wordmark */}
      <a
        href="#studio"
        onClick={(e) => {
          e.preventDefault();
        }}
        className="font-display text-lg font-bold tracking-tight text-slate-100 whitespace-nowrap shrink-0"
      >
        AetherPen 3D
      </a>

      {/* Zone 2: 4-5 concise single-line text navigation links */}
      <nav
        className="flex items-center gap-6 text-sm font-medium text-slate-300 overflow-x-auto"
        aria-label="Stage Workspace Sections"
      >
        <button
          type="button"
          onClick={() => onSelectStageTab('groups')}
          className={`hover:text-white transition-colors whitespace-nowrap shrink-0 pb-0.5 border-b-2 ${
            activeStageTab === 'groups'
              ? 'text-amber-400 border-amber-400'
              : 'border-transparent'
          }`}
        >
          Groups
        </button>
        <button
          type="button"
          onClick={() => onSelectStageTab('resources')}
          className={`hover:text-white transition-colors whitespace-nowrap shrink-0 pb-0.5 border-b-2 ${
            activeStageTab === 'resources'
              ? 'text-amber-400 border-amber-400'
              : 'border-transparent'
          }`}
        >
          Resources
        </button>
        <button
          type="button"
          onClick={() => onSelectStageTab('environment')}
          className={`hover:text-white transition-colors whitespace-nowrap shrink-0 pb-0.5 border-b-2 ${
            activeStageTab === 'environment'
              ? 'text-amber-400 border-amber-400'
              : 'border-transparent'
          }`}
        >
          Environment
        </button>
        <button
          type="button"
          onClick={() => onSelectStageTab('camera_export')}
          className={`hover:text-white transition-colors whitespace-nowrap shrink-0 pb-0.5 border-b-2 ${
            activeStageTab === 'camera_export'
              ? 'text-amber-400 border-amber-400'
              : 'border-transparent'
          }`}
        >
          Camera Sequence
        </button>
        <button
          type="button"
          onClick={onToggleClipboard}
          className={`hover:text-white transition-colors whitespace-nowrap shrink-0 pb-0.5 border-b-2 ${
            showClipboard
              ? 'text-sky-400 border-sky-400'
              : 'border-transparent'
          }`}
        >
          Reference Pad
        </button>
      </nav>

      {/* Zone 3: 1 primary action */}
      <div className="flex items-center shrink-0">
        <button
          type="button"
          onClick={onQuickExportModal}
          className="px-4 py-2 text-xs font-semibold text-slate-950 bg-amber-400 rounded-lg hover:bg-amber-300 transition-colors whitespace-nowrap shrink-0"
        >
          Export Scene
        </button>
      </div>
    </header>
  );
};
