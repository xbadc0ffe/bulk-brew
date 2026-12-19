// Shared pieces for the app: presentational components, data hooks, and
// the key-value store they persist to. No screen layout lives here.

export { ManaCost, Pip, SymbolText, type PipSize } from './ManaCost.tsx';
export { symbolName, symbolUrl } from './symbols.ts';
export { ui } from './styles.ts';
export {
  Segmented,
  Toggle,
  Stepper,
  RoleBar,
  RoleBars,
  CurveChart,
  Dropdown,
  MenuItem,
  MenuCheck,
  RarityPicker,
  type Variant,
  type SegmentOption,
} from './components/controls.tsx';
export {
  curveBuckets,
  interactionHint,
  primaryLacks,
  scanShortfall,
  styleChoicesFrom,
  NEAR_MISS_SHORTFALL,
  type ScannedSize,
  type ScansBySize,
  type StyleChoice,
  type Viability,
} from './data/analysis.ts';
export {
  useCommanderList,
  type CommanderFit,
  type CommanderList,
} from './data/useCommanderList.ts';
export { usePoolScans } from './data/usePoolScans.ts';
export {
  useBestDecks,
  BEST_DECKS_SHOWN,
  type BestDecks,
  type BestDecksSize,
} from './data/useBestDecks.ts';
export {
  poolStats,
  MV_BUCKETS,
  STAT_COLORS,
  type ColorCounts,
  type ColorRow,
  type PoolStats,
} from './data/poolStats.ts';
export {
  useAppearance,
  readAppearance,
  parseAppearance,
  APPEARANCE_KEY,
  APPEARANCE_MODES,
  TEXT_SIZES,
  THEME_COLORS,
  type Appearance,
  type AppearanceMode,
  type AppearanceState,
  type TextSize,
  type ThemeColor,
} from './data/useAppearance.ts';
export * from './attribution.ts';
export { compactCount } from './util/format.ts';
export {
  downloadText,
  readFileText,
  exportFilename,
  openedFileKind,
  fileNameFromUrl,
} from './util/files.ts';
export {
  openKv,
  trackSaves,
  type KeyValueStore,
  type StorageHealth,
  type TrackedStore,
} from './storage/kv.ts';
export {
  useStorageNotice,
  storageNotice,
  storedPartNames,
  type StorageNotice,
  type StorageNoticeOptions,
  type StorageNoticeState,
} from './data/useStorageNotice.ts';
export { CONFIG, CONFIG_PROBLEMS, DEFAULT_SETTINGS, DISPLAY_TAGS } from './data/config.ts';
export { usePack, type PackState } from './data/usePack.ts';
export {
  checkDue,
  choosePack,
  matchesFile,
  parsePackManifest,
  tagMisfit,
  toHex,
  updateVerdict,
  PACK_FILES,
  PACK_MANIFEST_FILE,
  type PackFileName,
  type PackManifest,
} from './data/packUpdate.ts';
export { usePool, type PoolActions, type PoolState } from './data/usePool.ts';
export {
  useImport,
  combineImportTexts,
  IMPORT_FORMAT_LABELS,
  type ImportFormat,
  type ImportPreview,
  type ImportState,
  type OpenLine,
} from './data/useImport.ts';
export { useSettings, type SettingsState } from './data/useSettings.ts';
export { useDecks, type DecksState } from './data/useDecks.ts';
export { useBuildFlow, type BuildFlow, type BuildFlowInput } from './data/useBuildFlow.ts';
export { useDeckOptions, type DeckOptions, type DeckOptionsInput } from './data/useDeckOptions.ts';
export { useCardDetail, type CardDetailState, type OpenCard } from './data/useCardDetail.ts';
export { useWindowedRows, type WindowedRows } from './data/useWindowedRows.ts';
export { PHONE_QUERY, useMediaQuery } from './data/useMediaQuery.ts';
export { useStatus } from './data/useStatus.ts';
export { isScryfallApi } from './data/scryfallGate.ts';
export { poolShortfall, shortfallMessage } from './data/poolCheck.ts';
export { useDeckActions, type DeckActions } from './data/useDeckActions.ts';
export { applyBackup, restoreQuestion, type RestoreParts } from './data/backup.ts';
export {
  poolRows,
  poolSummary,
  poolFacets,
  cardTags,
  colorKey,
  filterCount,
  majorTags,
  nextSort,
  subtypesOf,
  typeParts,
  COLOR_KEYS,
  EMPTY_FILTERS,
  MV_OPS,
  TYPE_KEYS,
  type CardTag,
  type ColorKey,
  type Facet,
  type MvOp,
  type PoolFacets,
  type PoolFilters,
  type PoolRow,
  type PoolSort,
  type PoolSummary,
  type SortKey,
  type TypeKey,
} from './data/poolView.ts';
export {
  DeckList,
  DeckExplanation,
  DeckCounts,
  type DeckListProps,
} from './components/DeckParts.tsx';
export {
  ColorBreakdown,
  ColorShareList,
  ColorWheel,
  TypeBreakdown,
} from './components/DeckStats.tsx';
export {
  deckColorShares,
  deckStyleRows,
  deckTypeCounts,
  type ColorShare,
  type StyleRow,
  type TypeCount,
} from './data/deckStats.ts';
export {
  ChoiceDialog,
  ConfirmDialog,
  type Choice,
  type ConfirmDialogProps,
} from './components/ConfirmDialog.tsx';
export {
  archetypeInfo,
  deckColors,
  deckFilename,
  deckGroups,
  landCount,
  nearestNote,
  savedLabel,
  copiesOf,
  type DeckGroup,
  type DeckRow,
} from './data/deckGroups.ts';
export { CardImage, type CardImageProps } from './components/CardImage.tsx';
export { CardArt } from './components/CardArt.tsx';
export { TextCard } from './components/TextCard.tsx';
export { CardDetail, type CardDetailProps } from './components/CardDetail.tsx';
export { ReplaceDialog } from './components/ReplaceDialog.tsx';
export { ErrorBoundary } from './components/ErrorBoundary.tsx';
export { Sheet, type SheetProps } from './components/Sheet.tsx';
export { overlayOpen, subscribeOverlay } from './components/overlay.ts';
export { appUpdate, BUILD_QUESTION, showUpdateNotice, type UpdateEnv } from './data/appUpdate.ts';
export { STORAGE_KEYS } from './storage/keys.ts';
