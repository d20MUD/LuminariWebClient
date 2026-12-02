import AnsiToHtml from 'ansi-to-html'
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, ChangeEvent, FormEvent, KeyboardEvent as ReactKeyboardEvent, MouseEvent as ReactMouseEvent } from 'react'
import type { ReactNode } from 'react'
import { getAppSettings } from '../shared/app-settings.ts'
import type { AppSettings } from '../shared/app-settings.ts'
import {
  defaultMsdpVariables,
  isWildernessRoomVnum,
  isMovementCommandInput,
  normalizeMsdpVariableMap,
} from '../shared/mud.ts'
import type {
  ClientMessage,
  ConnectionStatus,
  GraphicMapData,
  GraphicMapRoom,
  MsdpVariableKey,
  MsdpVariableMap,
  MudState,
  MudValue,
  ServerMessage,
} from '../shared/mud.ts'
import { createTerminalScrollController } from './terminal-scroll.ts'
import type { TerminalScrollController } from './terminal-scroll.ts'
import { CharacterCreationPanel } from './CharacterCreation.tsx'
import { parseCreationStep } from './character-creation.ts'
import type { CreationStep } from './character-creation.ts'
import { ClanPanel } from './ClanPanel.tsx'
import './App.css'

const appSettings = getAppSettings(import.meta.env.DEV)

const DEFAULT_HOST = appSettings.connection.defaultHost
const DEFAULT_PORT = appSettings.connection.defaultPort
const CUSTOM_MUD_VALUE = '__custom__'
const MUD_LOGOS: Record<string, string> = {
  krynn: '/skins/krynn-logo.png',
  faerun: '/skins/faerun-logo.png',
  starwars: '/skins/starwars-logo.png',
  luminari: '/skins/luminari-logo.svg',
}
const DEFAULT_TERMINAL_HISTORY_LINES = 200
const MAX_TERMINAL_HISTORY_LINES = 2000
const COMMAND_HISTORY_LIMIT = 100
const AUTOMATION_COOKIE_MAX_AGE = 60 * 60 * 24 * 365
const AUTOMATION_COOKIE_CHUNK_SIZE = 3000
const AUTOMATION_RECURSION_LIMIT = 10
// Toggle the character creation entry point without removing the creation UI.
const ENABLE_UI_CHARACTER_CREATION = true
const CLIENT_CONFIG_EXPORT_VERSION = 1
const WEBSOCKET_RECONNECT_INITIAL_DELAY_MS = 1000
const WEBSOCKET_RECONNECT_MAX_DELAY_MS = 30_000
const ALIASES_COOKIE_NAME = 'lwc.aliases'
const TRIGGERS_COOKIE_NAME = 'lwc.triggers'
const CLIENT_SETTINGS_COOKIE_NAME = 'lwc.settings'
const AUTO_LOGIN_PROFILES_STORAGE_KEY = 'lwc.auto-login-profiles'
const ANSI_ESCAPE_PATTERN = new RegExp(String.raw`\u001b\[[0-?]*[ -/]*[@-~]`, 'g')
const LUMINARI_COLOR_CHAR = '^'
const KRYNN_COLOR_CHAR = '\t'
const LUMINARI_COLOR_CODES: Record<string, string> = {
  n: '\u001b[0;00m',
  k: luminariRgbToAnsi('F000'),
  d: luminariRgbToAnsi('F000'),
  K: luminariRgbToAnsi('F111'),
  D: luminariRgbToAnsi('F111'),
  '1': luminariRgbToAnsi('F022'),
  '2': luminariRgbToAnsi('F055'),
  '3': luminariRgbToAnsi('F555'),
  r: luminariRgbToAnsi('F200'),
  R: luminariRgbToAnsi('F500'),
  g: luminariRgbToAnsi('F020'),
  G: luminariRgbToAnsi('F050'),
  y: luminariRgbToAnsi('F220'),
  Y: luminariRgbToAnsi('F550'),
  b: luminariRgbToAnsi('F002'),
  B: luminariRgbToAnsi('F005'),
  m: luminariRgbToAnsi('F202'),
  M: luminariRgbToAnsi('F505'),
  c: luminariRgbToAnsi('F022'),
  C: luminariRgbToAnsi('F055'),
  w: luminariRgbToAnsi('F222'),
  W: luminariRgbToAnsi('F555'),
  a: luminariRgbToAnsi('F014'),
  A: luminariRgbToAnsi('F025'),
  j: luminariRgbToAnsi('F031'),
  J: luminariRgbToAnsi('F142'),
  l: luminariRgbToAnsi('F140'),
  L: luminariRgbToAnsi('F250'),
  o: luminariRgbToAnsi('F520'),
  O: luminariRgbToAnsi('F530'),
  p: luminariRgbToAnsi('F301'),
  P: luminariRgbToAnsi('F413'),
  s: luminariRgbToAnsi('F300'),
  S: luminariRgbToAnsi('F411'),
  t: luminariRgbToAnsi('F320'),
  T: luminariRgbToAnsi('F431'),
  v: luminariRgbToAnsi('F104'),
  V: luminariRgbToAnsi('F215'),
  _: '\u001b[4m',
  '+': '\u001b[1m',
  '-': '\u001b[5m',
  '=': '\u001b[7m',
  '*': '@',
}
type KeyBindingDefinition = {
  id: string
  code: string
  key: string
  command: string
  enabled: boolean
}

const DEFAULT_KEY_BINDINGS: KeyBindingDefinition[] = [
  { id: 'keybind-numpad-1', code: 'Numpad1', key: '1', command: 'sw', enabled: true },
  { id: 'keybind-numpad-2', code: 'Numpad2', key: '2', command: 's', enabled: true },
  { id: 'keybind-numpad-3', code: 'Numpad3', key: '3', command: 'se', enabled: true },
  { id: 'keybind-numpad-4', code: 'Numpad4', key: '4', command: 'w', enabled: true },
  { id: 'keybind-numpad-5', code: 'Numpad5', key: '5', command: 'look', enabled: true },
  { id: 'keybind-numpad-6', code: 'Numpad6', key: '6', command: 'e', enabled: true },
  { id: 'keybind-numpad-7', code: 'Numpad7', key: '7', command: 'nw', enabled: true },
  { id: 'keybind-numpad-8', code: 'Numpad8', key: '8', command: 'n', enabled: true },
  { id: 'keybind-numpad-9', code: 'Numpad9', key: '9', command: 'ne', enabled: true },
  { id: 'keybind-numpad-add', code: 'NumpadAdd', key: '+', command: 'down', enabled: true },
  { id: 'keybind-numpad-subtract', code: 'NumpadSubtract', key: '-', command: 'up', enabled: true },
  { id: 'keybind-numpad-0', code: 'Numpad0', key: '0', command: 'in', enabled: true },
  { id: 'keybind-numpad-decimal', code: 'NumpadDecimal', key: '.', command: 'out', enabled: true },
]

const KEY_CODE_LABELS: Record<string, string> = {
  Numpad0: 'Numpad 0',
  Numpad1: 'Numpad 1',
  Numpad2: 'Numpad 2',
  Numpad3: 'Numpad 3',
  Numpad4: 'Numpad 4',
  Numpad5: 'Numpad 5',
  Numpad6: 'Numpad 6',
  Numpad7: 'Numpad 7',
  Numpad8: 'Numpad 8',
  Numpad9: 'Numpad 9',
  NumpadAdd: 'Numpad +',
  NumpadSubtract: 'Numpad -',
  NumpadDecimal: 'Numpad .',
}

type BarConfig = {
  id: string
  label: string
  valueText: string
  percentage: number
  ariaLabel: string
  availabilityKind: 'present' | 'loading' | 'offline' | 'error' | 'unavailable'
  accentClass: string
  widthValue: string
}

type SidebarTabId = 'clan' | 'roomContents' | 'character' | 'gear' | 'quests' | 'group' | 'affects'

type MapPanelTabId = 'graphic' | 'graphicLegend' | 'ascii' | 'asciiLegend'

type SidebarWidthUnit = 'percent' | 'pixels'

type GaugeId = 'health' | 'psp' | 'movement' | 'experience' | 'opponent' | 'tank'

type StandardGaugeId = 'health' | 'psp' | 'movement' | 'experience'

type CombatGaugeId = 'opponent' | 'tank'

type GaugeVisibilityMode = 'never' | 'combat' | 'always'

type GaugeSizeSettings = {
  widthUnit: SidebarWidthUnit
  widthPercent: number
  widthPixels: number
}

type StandardGaugeSettings = GaugeSizeSettings & {
  visible: boolean
}

type CombatGaugeSettings = GaugeSizeSettings & {
  visibilityMode: GaugeVisibilityMode
}

type LayoutGaugeSettings = {
  health: StandardGaugeSettings
  psp: StandardGaugeSettings
  movement: StandardGaugeSettings
  experience: StandardGaugeSettings
  opponent: CombatGaugeSettings
  tank: CombatGaugeSettings
}

type PlayerInfoSectionId =
  | 'characterName'
  | 'race'
  | 'className'
  | 'abilityScores'
  | 'savingThrows'
  | 'position'
  | 'attack'
  | 'armorClass'
  | 'alignment'
  | 'money'

type DefaultMapType = 'graphic' | 'ascii'

type SidebarTab = {
  id: SidebarTabId
  label: string
}

type MapPanelTab = {
  id: MapPanelTabId
  label: string
  panelLabel: string
}

type MapLegendItem = {
  id: string
  label: string
  detail: string
  sample?: string
  sector?: number
}

type AliasDefinition = {
  id: string
  pattern: string
  expansion: string
  enabled: boolean
}

type TriggerDefinition = {
  id: string
  pattern: string
  action: string
  enabled: boolean
}

type SidebarFontFamily = 'sans' | 'mono' | 'serif'
type ChatPanePosition = 'column' | 'below-sidebar'
type LayoutColumnId = 'main' | 'sidebar' | 'chat'
type LayoutColumnPosition = 'left' | 'center' | 'right'

type AutoLoginProfile = {
  id: string
  mudId: 'krynn' | 'faerun' | 'starwars'
  accountName: string
  accountPassword: string
  characterName: string
  autoLogin: boolean
}

const OUTPUT_WINDOWS = [
  { id: 'help', label: 'Help' },
  { id: 'lore', label: 'Lore' },
  { id: 'score', label: 'Score' },
  { id: 'who', label: 'Who' },
  { id: 'loot', label: 'Loot drops' },
  { id: 'questAcceptance', label: 'Quest acceptance' },
  { id: 'questCompletion', label: 'Quest completion' },
  { id: 'availableQuests', label: 'Available quests' },
  { id: 'questDetails', label: 'Quest details' },
] as const

type OutputWindowId = (typeof OUTPUT_WINDOWS)[number]['id']
type WindowPreferences = Record<OutputWindowId, boolean>
const DEFAULT_WINDOW_PREFERENCES: WindowPreferences = { help: true, lore: true, score: true, who: true, loot: true, questAcceptance: true, questCompletion: true, availableQuests: true, questDetails: true }

function OutputWindowsControls({ windows, onChange }: { windows: WindowPreferences; onChange: (updates: Partial<WindowPreferences>) => void }) {
  return <>
    <fieldset>
      <legend>Pop-up windows</legend>
      {OUTPUT_WINDOWS.map(({ id, label }) => <label key={id} className="output-window-option">
        <input type="checkbox" checked={windows[id]} onChange={(event) => onChange({ [id]: event.target.checked })} />
        {label}
      </label>)}
    </fieldset>
    <div className="output-window-actions">
      <button type="button" onClick={() => onChange(Object.fromEntries(OUTPUT_WINDOWS.map(({ id }) => [id, true])))}>All on</button>
      <button type="button" onClick={() => onChange(Object.fromEntries(OUTPUT_WINDOWS.map(({ id }) => [id, false])))}>All off</button>
    </div>
    <p className="automation-menu-help">Unchecked windows show their content in the main output.</p>
  </>
}

function normalizeWindowPreferences(value: unknown): WindowPreferences {
  const record = value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
  return Object.fromEntries(OUTPUT_WINDOWS.map(({ id }) => [id, typeof record[id] === 'boolean' ? record[id] : true])) as WindowPreferences
}

type ClientSettings = {
  windows: WindowPreferences
  connection: {
    defaultMudId: string
    customMudName: string
    customHost: string
    customPort: number
    autoLoginEnabled: boolean
  }
  layout: {
    minimalistMode: boolean
    sidebarWidthUnit: SidebarWidthUnit
    sidebarWidthPercent: number
    sidebarWidthPixels: number
    chatDock: 'left' | 'right'
    chatFontFamily: SidebarFontFamily
    chatFontSize: number
    chatPanePosition: ChatPanePosition
    chatPaneWidthUnit: SidebarWidthUnit
    chatPaneWidthPercent: number
    chatPaneWidthPixels: number
    chatPaneHeightUnit: SidebarWidthUnit
    chatPaneHeightPercent: number
    chatPaneHeightPixels: number
    columnOrder: LayoutColumnId[]
    gauges: LayoutGaugeSettings
    mapPanels: Record<MapPanelTabId, boolean>
    sidebarTabs: Record<SidebarTabId, boolean>
    playerInfoSections: Record<PlayerInfoSectionId, boolean>
  }
  terminal: {
    fontSize: number
    lineHeight: number
    maxHistoryLines: number
    autoScroll: boolean
    wrapLines: boolean
  }
  minimap: {
    fontSize: number
    paneHeight: number
    defaultMapType: DefaultMapType
  }
  sidebar: {
    fontFamily: SidebarFontFamily
    fontSize: number
  }
  keyBindings: KeyBindingDefinition[]
  msdp: MsdpVariableMap
}

type AutomationNotice = {
  kind: 'success' | 'error'
  text: string
}

type AutomationMenuId = 'windows' | 'aliases' | 'triggers' | 'keyBindings' | 'msdpVars' | 'layout' | 'settings'

const DEFAULT_LAYOUT_MAP_PANELS: Record<MapPanelTabId, boolean> = {
  graphic: true,
  graphicLegend: true,
  ascii: true,
  asciiLegend: true,
}

const DEFAULT_LAYOUT_SIDEBAR_TABS: Record<SidebarTabId, boolean> = {
  clan: true,
  roomContents: true,
  character: true,
  gear: true,
  quests: true,
  group: true,
  affects: true,
}

const DEFAULT_LAYOUT_PLAYER_INFO_SECTIONS: Record<PlayerInfoSectionId, boolean> = {
  characterName: true,
  race: true,
  className: true,
  abilityScores: true,
  savingThrows: true,
  position: true,
  attack: true,
  armorClass: true,
  alignment: true,
  money: true,
}

const DEFAULT_LAYOUT_GAUGES: LayoutGaugeSettings = {
  health: { visible: true, widthUnit: 'percent', widthPercent: 24, widthPixels: 220 },
  psp: { visible: true, widthUnit: 'percent', widthPercent: 24, widthPixels: 220 },
  movement: { visible: true, widthUnit: 'percent', widthPercent: 24, widthPixels: 220 },
  experience: { visible: true, widthUnit: 'percent', widthPercent: 24, widthPixels: 220 },
  opponent: { visibilityMode: 'combat', widthUnit: 'percent', widthPercent: 24, widthPixels: 220 },
  tank: { visibilityMode: 'combat', widthUnit: 'percent', widthPercent: 24, widthPixels: 220 },
}

const SIDEBAR_WIDTH_UNIT_OPTIONS: Array<{ value: SidebarWidthUnit; label: string }> = [
  { value: 'percent', label: 'Percentage' },
  { value: 'pixels', label: 'Pixels' },
]

const CHAT_PANE_POSITION_OPTIONS: Array<{ value: ChatPanePosition; label: string }> = [
  { value: 'column', label: 'In its own column' },
  { value: 'below-sidebar', label: 'Below player info' },
]

const LAYOUT_COLUMN_OPTIONS: Array<{ id: LayoutColumnId; label: string }> = [
  { id: 'main', label: 'Main window' },
  { id: 'sidebar', label: 'Map and player info' },
  { id: 'chat', label: 'Chat' },
]

const LAYOUT_COLUMN_POSITION_OPTIONS: Array<{ value: LayoutColumnPosition; label: string }> = [
  { value: 'left', label: 'Left' },
  { value: 'center', label: 'Center' },
  { value: 'right', label: 'Right' },
]

const STANDARD_GAUGE_OPTIONS: Array<{ id: StandardGaugeId; label: string }> = [
  { id: 'health', label: 'Health gauge' },
  { id: 'psp', label: 'PSP gauge' },
  { id: 'movement', label: 'Movement gauge' },
  { id: 'experience', label: 'Experience gauge' },
]

const COMBAT_GAUGE_OPTIONS: Array<{ id: CombatGaugeId; label: string }> = [
  { id: 'opponent', label: 'Opponent health gauge' },
  { id: 'tank', label: 'Tank health gauge' },
]

const GAUGE_VISIBILITY_MODE_OPTIONS: Array<{ value: GaugeVisibilityMode; label: string }> = [
  { value: 'never', label: 'Never show' },
  { value: 'combat', label: 'Show only in combat' },
  { value: 'always', label: 'Show always' },
]

const DEFAULT_CLIENT_SETTINGS: ClientSettings = {
  windows: DEFAULT_WINDOW_PREFERENCES,
  connection: {
    defaultMudId: findMatchingMudPresetId(appSettings.connection.muds, DEFAULT_HOST, DEFAULT_PORT) ?? CUSTOM_MUD_VALUE,
    customMudName: '',
    customHost: DEFAULT_HOST,
    customPort: DEFAULT_PORT,
    autoLoginEnabled: true,
  },
  layout: {
    minimalistMode: false,
    sidebarWidthUnit: 'pixels',
    sidebarWidthPercent: 30,
    sidebarWidthPixels: 416,
    chatDock: 'left',
    chatFontFamily: 'mono',
    chatFontSize: 14,
    chatPanePosition: 'column',
    chatPaneWidthUnit: 'pixels',
    chatPaneWidthPercent: 30,
    chatPaneWidthPixels: 360,
    chatPaneHeightUnit: 'percent',
    chatPaneHeightPercent: 100,
    chatPaneHeightPixels: 480,
    columnOrder: ['main', 'chat', 'sidebar'],
    gauges: {
      health: { ...DEFAULT_LAYOUT_GAUGES.health },
      psp: { ...DEFAULT_LAYOUT_GAUGES.psp },
      movement: { ...DEFAULT_LAYOUT_GAUGES.movement },
      experience: { ...DEFAULT_LAYOUT_GAUGES.experience },
      opponent: { ...DEFAULT_LAYOUT_GAUGES.opponent },
      tank: { ...DEFAULT_LAYOUT_GAUGES.tank },
    },
    mapPanels: { ...DEFAULT_LAYOUT_MAP_PANELS },
    sidebarTabs: { ...DEFAULT_LAYOUT_SIDEBAR_TABS },
    playerInfoSections: { ...DEFAULT_LAYOUT_PLAYER_INFO_SECTIONS },
  },
  terminal: {
    fontSize: 14,
    lineHeight: 1.55,
    maxHistoryLines: DEFAULT_TERMINAL_HISTORY_LINES,
    autoScroll: true,
    wrapLines: true,
  },
  minimap: {
    fontSize: 14,
    paneHeight: 16,
    defaultMapType: 'graphic',
  },
  sidebar: {
    fontFamily: 'mono',
    fontSize: 13,
  },
  keyBindings: getDefaultKeyBindings(),
  msdp: normalizeMsdpVariableMap(defaultMsdpVariables),
}

const OUTPUT_FONT_SIZE_OPTIONS = [8, 9, 10, 11, 12, 13, 14, 15, 16, 18, 20, 22, 24]
const OUTPUT_LINE_HEIGHT_OPTIONS = [
  { value: 1.35, label: 'Compact' },
  { value: 1.55, label: 'Normal' },
  { value: 1.75, label: 'Relaxed' },
]
const SIDEBAR_FONT_OPTIONS: Array<{ value: SidebarFontFamily; label: string }> = [
  { value: 'sans', label: 'Sans serif' },
  { value: 'mono', label: 'Monospace' },
  { value: 'serif', label: 'Serif' },
]
const DEFAULT_MAP_TYPE_OPTIONS: Array<{ value: DefaultMapType; label: string }> = [
  { value: 'graphic', label: 'Graphical' },
  { value: 'ascii', label: 'ASCII' },
]
const SIDEBAR_FONT_FAMILIES: Record<SidebarFontFamily, string> = {
  sans: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  mono: 'var(--mono)',
  serif: 'ui-serif, Georgia, Cambria, "Times New Roman", serif',
}
const MSDP_VARIABLE_GROUPS: Array<{
  title: string
  description: string
  fields: Array<{ key: MsdpVariableKey; label: string }>
}> = [
  {
    title: 'Character',
    description: 'Profile and core stat variables used in the character panel.',
    fields: [
      { key: 'characterName', label: 'Character name' },
      { key: 'title', label: 'Title' },
      { key: 'level', label: 'Level' },
      { key: 'race', label: 'Race' },
      { key: 'className', label: 'Class' },
      { key: 'position', label: 'Position' },
      { key: 'alignment', label: 'Alignment' },
      { key: 'money', label: 'Money' },
      { key: 'bank', label: 'Bank balance' },
    ],
  },
  {
    title: 'Status and attributes',
    description: 'Values that drive the bars and ability score sections.',
    fields: [
      { key: 'health', label: 'Health' },
      { key: 'healthMax', label: 'Health max' },
      { key: 'psp', label: 'PSP' },
      { key: 'pspMax', label: 'PSP max' },
      { key: 'movement', label: 'Movement' },
      { key: 'movementMax', label: 'Movement max' },
      { key: 'experience', label: 'Experience' },
      { key: 'experienceMax', label: 'Experience max' },
      { key: 'experienceTnl', label: 'Experience to next level' },
      { key: 'strength', label: 'Strength' },
      { key: 'dexterity', label: 'Dexterity' },
      { key: 'constitution', label: 'Constitution' },
      { key: 'intelligence', label: 'Intelligence' },
      { key: 'wisdom', label: 'Wisdom' },
      { key: 'charisma', label: 'Charisma' },
      { key: 'fortitude', label: 'Fortitude' },
      { key: 'reflex', label: 'Reflex' },
      { key: 'willpower', label: 'Willpower' },
      { key: 'attackBonus', label: 'Attack bonus' },
      { key: 'armorClass', label: 'Armor class' },
    ],
  },
  {
    title: 'Panels and map',
    description: 'Variables that populate the minimap, quest, group, and affects panels.',
    fields: [
      { key: 'minimap', label: 'Minimap' },
      { key: 'graphicMap', label: 'Graphic map' },
      { key: 'wildernessGraphicMap', label: 'Wilderness graphic map' },
      { key: 'affects', label: 'Affects' },
      { key: 'cooldowns', label: 'Cooldowns (Star Wars)' },
      { key: 'group', label: 'Group' },
      { key: 'questInfo', label: 'Quest info' },
      { key: 'bacta', label: 'Bacta (Star Wars)' },
      { key: 'powerCells', label: 'Power cells (Star Wars)' },
      { key: 'gear', label: 'Gear condition (Star Wars)' },
    ],
  },
  {
    title: 'Combat targets',
    description: 'Opponent and tank data shown in the status bars.',
    fields: [
      { key: 'opponentName', label: 'Opponent name' },
      { key: 'opponentHealth', label: 'Opponent health' },
      { key: 'opponentHealthMax', label: 'Opponent health max' },
      { key: 'tankName', label: 'Tank name' },
      { key: 'tankHealth', label: 'Tank health' },
      { key: 'tankHealthMax', label: 'Tank health max' },
    ],
  },
]

const SIDEBAR_TABS: SidebarTab[] = [
  { id: 'character', label: 'Player info' },
  { id: 'clan', label: 'Clan' },
  { id: 'gear', label: 'Gear' },
  { id: 'quests', label: 'Quests' },
  { id: 'roomContents', label: 'Room contents' },
  { id: 'group', label: 'Group' },
  { id: 'affects', label: 'Affects' },
]

const LAYOUT_MAP_TOGGLE_OPTIONS: Array<{ id: MapPanelTabId; label: string }> = [
  { id: 'graphic', label: 'Graphic map' },
  { id: 'graphicLegend', label: 'Graphic legend' },
  { id: 'ascii', label: 'ASCII map' },
  { id: 'asciiLegend', label: 'ASCII legend' },
]

const LAYOUT_SIDEBAR_TOGGLE_OPTIONS: Array<{ id: SidebarTabId; label: string }> = [
  { id: 'clan', label: 'Clan tab' },
  { id: 'roomContents', label: 'Room contents tab' },
  { id: 'character', label: 'Player info tab' },
  { id: 'gear', label: 'Gear tab' },
  { id: 'group', label: 'Group tab' },
  { id: 'affects', label: 'Affects tab' },
  { id: 'quests', label: 'Quest tab' },
]

const PLAYER_INFO_SECTION_TOGGLE_OPTIONS: Array<{ id: PlayerInfoSectionId; label: string }> = [
  { id: 'characterName', label: 'Character name' },
  { id: 'race', label: 'Race' },
  { id: 'className', label: 'Class' },
  { id: 'abilityScores', label: 'Ability scores' },
  { id: 'savingThrows', label: 'Saving throws' },
  { id: 'position', label: 'Position' },
  { id: 'attack', label: 'Attack' },
  { id: 'armorClass', label: 'Armor class' },
  { id: 'alignment', label: 'Alignment' },
  { id: 'money', label: 'Money' },
]

const MAP_PANEL_TABS: MapPanelTab[] = [
  { id: 'graphic', label: 'Graphic', panelLabel: 'Graphic map' },
  { id: 'graphicLegend', label: 'Legend', panelLabel: 'Graphic map legend' },
  { id: 'ascii', label: 'ASCII', panelLabel: 'ASCII map' },
  { id: 'asciiLegend', label: 'Legend', panelLabel: 'ASCII map legend' },
]

const GRAPHIC_MAP_LEGEND_ITEMS: MapLegendItem[] = [
  { id: 'inside', sector: 0, label: 'Inside', detail: 'Standard indoor room sector.', sample: '\\tn.\\tn' },
  { id: 'city', sector: 1, label: 'City', detail: 'City streets and plazas.', sample: '\\twC\\tn' },
  { id: 'field', sector: 2, label: 'Field', detail: 'Open plains and fields.', sample: '\\tg,\\tn' },
  { id: 'forest', sector: 3, label: 'Forest', detail: 'Wooded terrain.', sample: '\\tG\\t=Y\\tn' },
  { id: 'hills', sector: 4, label: 'Hills', detail: 'Rolling hills.', sample: '\\ty^\\tn' },
  { id: 'mountain', sector: 5, label: 'Mountain', detail: 'Mountain terrain.', sample: '\\trm\\tn' },
  { id: 'water-swim', sector: 6, label: 'Water', detail: 'Swimmable water.', sample: '\\tc\\t=~\\tn' },
  { id: 'water-noswim', sector: 7, label: 'Deep water', detail: 'Water that cannot be crossed normally.', sample: '\\tb\\t==\\tn' },
  { id: 'flying', sector: 8, label: 'Air', detail: 'Open air or flying terrain.', sample: '\\tC^\\tn' },
  { id: 'underwater', sector: 9, label: 'Underwater', detail: 'Submerged rooms.', sample: '\\tbU\\tn' },
  { id: 'roads', sector: 11, label: 'Road', detail: 'Road segments and intersections.', sample: '\\tD+\\tn' },
  { id: 'desert', sector: 14, label: 'Desert', detail: 'Dry desert terrain.', sample: '\\tY.\\tn' },
  { id: 'ocean', sector: 15, label: 'Ocean', detail: 'Open ocean water.', sample: '\\tB\\t=o\\tn' },
  { id: 'marsh', sector: 16, label: 'Marsh', detail: 'Wetlands and bogs.', sample: '\\tM,\\tn' },
  { id: 'high-mountain', sector: 17, label: 'High mountain', detail: 'High, difficult peaks.', sample: '\\tRM\\tn' },
  { id: 'planes', sector: 18, label: 'Planes', detail: 'Extraplanar terrain.', sample: '\\tM.\\tn' },
  { id: 'underdark', sector: 19, label: 'Underdark wilds', detail: 'Underground wilderness.', sample: '\\tM\\t=Y\\tn' },
  { id: 'ud-city', sector: 20, label: 'Underdark city', detail: 'Underground settlements.', sample: '\\tmC\\tn' },
  { id: 'ud-inside', sector: 21, label: 'Underdark inside', detail: 'Underground interior rooms.', sample: '\\tm.\\tn' },
  { id: 'ud-water', sector: 22, label: 'Underdark water', detail: 'Underground swimmable water.', sample: '\\tm\\t=~\\tn' },
  { id: 'lava', sector: 25, label: 'Lava', detail: 'Hazardous lava terrain.', sample: '\\tR.\\tn' },
  { id: 'cave', sector: 29, label: 'Cave', detail: 'Natural cave rooms.', sample: '\\tMC\\tn' },
  { id: 'jungle', sector: 30, label: 'Jungle', detail: 'Dense jungle terrain.', sample: '\\tg&\\tn' },
  { id: 'tundra', sector: 31, label: 'Tundra', detail: 'Frozen plains.', sample: '\\tW.\\tn' },
  { id: 'taiga', sector: 32, label: 'Taiga', detail: 'Cold evergreen forest.', sample: '\\tgA\\tn' },
  { id: 'beach', sector: 33, label: 'Beach', detail: 'Coastal shorelines.', sample: '\\ty:\\tn' },
  { id: 'seaport', sector: 34, label: 'Seaport', detail: 'Harbor or port room.', sample: '\\tRS\\tn' },
  { id: 'inside-room', sector: 35, label: 'Inside room', detail: 'Special indoor-room sector.', sample: '\\ty*\\tn' },
  { id: 'river', sector: 36, label: 'River', detail: 'Flowing river water.', sample: '\\tc\\t=~\\tn' },
]

const GRAPHIC_MAP_SPECIAL_LEGEND_ITEMS: MapLegendItem[] = [
  { id: 'marker-up', label: 'Up exit', detail: 'Visible upward exit from the room.', sample: '↑' },
  { id: 'marker-down', label: 'Down exit', detail: 'Visible downward exit from the room.', sample: '↓' },
  { id: 'marker-in', label: 'Inside exit', detail: 'Visible inside exit.', sample: '🚪↘' },
  { id: 'marker-out', label: 'Outside exit', detail: 'Visible outside exit.', sample: '🚪↗' },
]

const ASCII_MAP_LEGEND_ITEMS: MapLegendItem[] = [
  { id: 'ascii-player', label: 'Player', detail: 'Current room marker from asciimap.c (SECT_HERE).', sample: '\\tW&\\tn' },
  { id: 'ascii-strange', label: 'Strange link', detail: 'One-way or unusual connection.', sample: '\\tR?\\tn' },
  { id: 'ascii-door-ns', label: 'North-south exit', detail: 'Compact door glyph for N/S exits.', sample: '|' },
  { id: 'ascii-door-ew', label: 'East-west exit', detail: 'Compact door glyph for E/W exits.', sample: '-' },
  { id: 'ascii-door-ne', label: 'Diagonal exit', detail: 'Compact diagonal exit glyph.', sample: '/' },
  { id: 'ascii-door-nw', label: 'Diagonal exit', detail: 'Compact diagonal exit glyph.', sample: '\\\\' },
  { id: 'ascii-door-up', label: 'Up exit', detail: 'Compact upward exit glyph.', sample: '\\tr+\\tn' },
  { id: 'ascii-door-down', label: 'Down exit', detail: 'Compact downward exit glyph.', sample: '\\tr-\\tn' },
  { id: 'ascii-inside', label: 'Inside', detail: 'Standard indoor room.', sample: '\\tn.\\tn' },
  { id: 'ascii-city', label: 'City', detail: 'City streets and plazas.', sample: '\\twC\\tn' },
  { id: 'ascii-field', label: 'Field', detail: 'Plains and fields.', sample: '\\tg,\\tn' },
  { id: 'ascii-forest', label: 'Forest', detail: 'Wooded terrain.', sample: '\\tG\\t=Y\\tn' },
  { id: 'ascii-hills', label: 'Hills', detail: 'Rolling hills.', sample: '\\ty^\\tn' },
  { id: 'ascii-mountain', label: 'Mountain', detail: 'Mountain terrain.', sample: '\\trm\\tn' },
  { id: 'ascii-water', label: 'Water', detail: 'Swimmable water.', sample: '\\tc\\t=~\\tn' },
  { id: 'ascii-water-deep', label: 'Deep water', detail: 'No-swim water.', sample: '\\tb\\t==\\tn' },
  { id: 'ascii-underwater', label: 'Underwater', detail: 'Underwater room.', sample: '\\tbU\\tn' },
  { id: 'ascii-road', label: 'Road', detail: 'Roads and intersections.', sample: '\\tD+\\tn' },
  { id: 'ascii-desert', label: 'Desert', detail: 'Dry desert terrain.', sample: '\\tY.\\tn' },
  { id: 'ascii-ocean', label: 'Ocean', detail: 'Open ocean.', sample: '\\tB\\t=o\\tn' },
  { id: 'ascii-marsh', label: 'Marsh', detail: 'Wetlands and marshes.', sample: '\\tM,\\tn' },
  { id: 'ascii-cave', label: 'Cave', detail: 'Cave terrain.', sample: '\\tMC\\tn' },
  { id: 'ascii-jungle', label: 'Jungle', detail: 'Jungle terrain.', sample: '\\tg&\\tn' },
  { id: 'ascii-tundra', label: 'Tundra', detail: 'Frozen plains.', sample: '\\tW.\\tn' },
  { id: 'ascii-taiga', label: 'Taiga', detail: 'Cold evergreen forest.', sample: '\\tgA\\tn' },
  { id: 'ascii-beach', label: 'Beach', detail: 'Coastline and shore.', sample: '\\ty:\\tn' },
  { id: 'ascii-seaport', label: 'Seaport', detail: 'Harbor room.', sample: '\\tRS\\tn' },
  { id: 'ascii-river', label: 'River', detail: 'River terrain.', sample: '\\tc\\t=~\\tn' },
]

function App() {
  const initialClientSettings = loadClientSettingsFromCookies()
  const initialConnectionDefaults = resolveConnectionDefaults(appSettings, initialClientSettings, getUrlMudId())
  const [uiSettings, setUiSettings] = useState<AppSettings>(appSettings)
  const [mudState, setMudState] = useState<MudState>({})
  const [questNotifications, setQuestNotifications] = useState<QuestNotification[]>([])
  const lastQuestAcceptanceIdRef = useRef<string | null>(null)
  const lastQuestCompletionIdRef = useRef<string | null>(null)
  const [infoModals, setInfoModals] = useState<{ kind: 'Score' | 'Who' | 'Loot'; info: HelpInfo }[]>([])
  const lastInfoIdsRef = useRef<Record<string, string>>({})
  const [loreModals, setLoreModals] = useState<HelpInfo[]>([])
  const lastLoreResponseIdRef = useRef<string | null>(null)
  const [helpModal, setHelpModal] = useState<HelpInfo | null>(null)
  const lastHelpResponseIdRef = useRef<string | null>(null)
  const [host, setHost] = useState(initialConnectionDefaults.host)
  const [port, setPort] = useState(initialConnectionDefaults.port)
  const [selectedMudId, setSelectedMudId] = useState(initialConnectionDefaults.selectedMudId)
  const isStarWarsConnection = selectedMudId === 'starwars'

  useLayoutEffect(() => {
    const theme = ['krynn', 'faerun', 'starwars', 'luminari'].includes(selectedMudId)
      ? selectedMudId
      : 'default'
    document.documentElement.dataset.mudTheme = theme
    return () => { delete document.documentElement.dataset.mudTheme }
  }, [selectedMudId])
  const [command, setCommand] = useState('')
  const [commandHistory, setCommandHistory] = useState<string[]>([])
  const [historyIndex, setHistoryIndex] = useState<number | null>(null)
  const [historyDraft, setHistoryDraft] = useState('')
  const [aliases, setAliases] = useState<AliasDefinition[]>(() => loadAliasesFromCookies())
  const [triggers, setTriggers] = useState<TriggerDefinition[]>(() => loadTriggersFromCookies())
  const [clientSettings, setClientSettings] = useState<ClientSettings>(initialClientSettings)
  const [autoLoginProfiles, setAutoLoginProfiles] = useState<AutoLoginProfile[]>(() => loadAutoLoginProfiles())
  const [isAutoLoginDialogOpen, setIsAutoLoginDialogOpen] = useState(false)
  const [isCreateAccountFormOpen, setIsCreateAccountFormOpen] = useState(false)
  const [creationAccount, setCreationAccount] = useState('')
  const [creationPassword, setCreationPassword] = useState('')
  const [saveCreationLogin, setSaveCreationLogin] = useState(false)
  const [creationStep, setCreationStep] = useState<CreationStep | null>(null)
  const [isCreationOpen, setIsCreationOpen] = useState(false)
  const creationStepRef = useRef<CreationStep | null>(null)
  const creationOpenRef = useRef(false)
  const creationConnectPendingRef = useRef(false)
  const creationSessionEnabledRef = useRef(false)
  const creationLoginRef = useRef<{ accountName: string; accountPassword: string; save: boolean } | null>(null)
  const [isAutoLoginEditorOpen, setIsAutoLoginEditorOpen] = useState(false)
  const [editingAutoLoginProfile, setEditingAutoLoginProfile] = useState<AutoLoginProfile | null>(null)
  const [automationNotice, setAutomationNotice] = useState<AutomationNotice | null>(null)
  const [terminalOutput, setTerminalOutput] = useState('Connect to a LuminariMUD-compatible server to begin.')
  const [chatOutput, setChatOutput] = useState('')
  const [isChatPaneCollapsed, setIsChatPaneCollapsed] = useState(false)
  const [hasUnreadTerminalOutput, setHasUnreadTerminalOutput] = useState(false)
  const [proxyReady, setProxyReady] = useState(false)
  const [status, setStatus] = useState<ConnectionStatus>('idle')
  const [statusDetail, setStatusDetail] = useState('Awaiting connection.')
  const [isHeaderVisible, setIsHeaderVisible] = useState(true)
  const [openAutomationMenu, setOpenAutomationMenu] = useState<AutomationMenuId | null>(null)
  const [activeSidebarTab, setActiveSidebarTab] = useState<SidebarTabId>(() =>
    getDefaultSidebarTab(initialClientSettings, initialConnectionDefaults.selectedMudId === 'starwars'),
  )
  const [activeMapTab, setActiveMapTab] = useState<MapPanelTabId>(() => getDefaultMapPanelTab(initialClientSettings))
  const socketRef = useRef<WebSocket | null>(null)
  const terminalRef = useRef<HTMLDivElement | null>(null)
  const terminalContentRef = useRef<HTMLDivElement | null>(null)
  const terminalScrollRef = useRef<TerminalScrollController | null>(null)
  const chatRef = useRef<HTMLDivElement | null>(null)
  const commandInputRef = useRef<HTMLInputElement | null>(null)
  const configFileInputRef = useRef<HTMLInputElement | null>(null)
  const menuBarRef = useRef<HTMLDivElement | null>(null)
  const triggerBufferRef = useRef('')
  const statusRef = useRef<ConnectionStatus>('idle')
  const aliasesRef = useRef<AliasDefinition[]>(aliases)
  const triggersRef = useRef<TriggerDefinition[]>(triggers)
  const clientSettingsRef = useRef(clientSettings)
  const terminalHistoryLineLimitRef = useRef(clientSettings.terminal.maxHistoryLines)
  const isStarWarsConnectionRef = useRef(isStarWarsConnection)
  const pendingStarWarsChatSpeakerRef = useRef('')
  const visibleMapTabs = useMemo(() => getVisibleMapPanelTabs(clientSettings.layout), [clientSettings.layout])
  const visibleSidebarTabs = useMemo(
    () => getVisibleSidebarTabs(clientSettings.layout, isStarWarsConnection, selectedMudId === 'krynn'),
    [clientSettings.layout, isStarWarsConnection, selectedMudId],
  )

  useEffect(() => {
    document.title = uiSettings.personalization.browserTitle
  }, [uiSettings.personalization.browserTitle])

  useEffect(() => {
    statusRef.current = status
  }, [status])

  useEffect(() => {
    isStarWarsConnectionRef.current = isStarWarsConnection
  }, [isStarWarsConnection])

  useEffect(() => {
    aliasesRef.current = aliases
    saveAliasesToCookies(aliases)
  }, [aliases])

  useEffect(() => {
    saveAutoLoginProfiles(autoLoginProfiles)
  }, [autoLoginProfiles])

  useEffect(() => {
    triggersRef.current = triggers
    saveTriggersToCookies(triggers)
  }, [triggers])

  useEffect(() => {
    clientSettingsRef.current = clientSettings
  }, [clientSettings])

  useEffect(() => {
    saveClientSettingsToCookies(normalizeClientSettings(clientSettings))
  }, [clientSettings])

  useEffect(() => {
    terminalHistoryLineLimitRef.current = clientSettings.terminal.maxHistoryLines
  }, [clientSettings.terminal.maxHistoryLines])

  useEffect(() => {
    if (!openAutomationMenu) {
      return
    }

    function handlePointerDown(event: PointerEvent) {
      if (event.target instanceof Node && menuBarRef.current?.contains(event.target)) {
        return
      }

      setOpenAutomationMenu(null)
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpenAutomationMenu(null)
      }
    }

    window.addEventListener('pointerdown', handlePointerDown)
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [openAutomationMenu])

  useEffect(() => {
    let active = true

    async function loadSettings() {
      try {
        const response = await fetch(getSettingsUrl())
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`)
        }

        const settings = (await response.json()) as AppSettings
        if (!active) {
          return
        }

        setUiSettings(settings)
        const connectionDefaults = resolveConnectionDefaults(settings, clientSettingsRef.current, getUrlMudId())
        setHost(connectionDefaults.host)
        setPort(connectionDefaults.port)
        setSelectedMudId(connectionDefaults.selectedMudId)
      } catch (error) {
        console.error('Failed to load app settings from /api/settings', error)
      }
    }

    void loadSettings()

    return () => {
      active = false
    }
  }, [])

  const sendMessage = useCallback((message: ClientMessage) => {
    const socket = socketRef.current
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      statusRef.current = 'error'
      setStatus('error')
      setStatusDetail('The local WebSocket proxy is unavailable. Please refresh the page.')
      setIsHeaderVisible(true)
      return
    }

    socket.send(JSON.stringify(message))
  }, [])

  const sendInputLine = useCallback(
    (text: string) => {
      if (statusRef.current !== 'connected') {
        return
      }

      sendMessage({ type: 'input', text })
    },
    [sendMessage],
  )

  const appendWindowOutput = useCallback((text: string) => {
    if (!terminalScrollRef.current?.isFollowing()) setHasUnreadTerminalOutput(true)
    setTerminalOutput((current) => trimTerminalOutputLines(
      `${current}\n${normalizeCapturedOutputText(text)}\n`, terminalHistoryLineLimitRef.current,
    ))
  }, [])

  const rememberCommand = useCallback((text: string) => {
    if (!text.trim() || isMovementCommandInput(text)) {
      return
    }

    setCommandHistory((current) => [...current, text].slice(-COMMAND_HISTORY_LIMIT))
  }, [])

  const dispatchInputText = useCallback(
    (text: string, options?: { rememberInHistory?: boolean }) => {
      const trimmed = text.trim()
      if (!trimmed) {
        return
      }

      if (options?.rememberInHistory ?? true) {
        rememberCommand(trimmed)
      }

      const expandedCommands = expandAliasCommands(trimmed, aliasesRef.current)
      for (const expandedCommand of expandedCommands) {
        sendInputLine(expandedCommand)
      }
    },
    [rememberCommand, sendInputLine],
  )

  useEffect(() => {
    let disposed = false
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null
    let reconnectAttempt = 0
    let stopHeartbeat = () => {}

    function connectWebSocket() {
      const socket = new WebSocket(getWebSocketUrl())
      socketRef.current = socket

      socket.addEventListener('open', () => {
        if (disposed || socketRef.current !== socket) {
          return
        }

        const reconnected = reconnectAttempt > 0
        reconnectAttempt = 0
        setProxyReady(true)
        stopHeartbeat()
        stopHeartbeat = startBrowserHeartbeat(socket)
        if (reconnected) {
          statusRef.current = 'disconnected'
          setStatus('disconnected')
          setStatusDetail('Web connection restored. Reconnect to the MUD to resume playing.')
          setIsHeaderVisible(true)
          return
        }

        setStatusDetail((current) =>
          current === 'Awaiting connection.' ? 'Proxy ready. Connect to start playing.' : current,
        )
      })

      socket.addEventListener('close', () => {
        stopHeartbeat()
        if (socketRef.current === socket) {
          socketRef.current = null
        }
        if (disposed) {
          return
        }

        const lostMudConnection = statusRef.current === 'connected' || statusRef.current === 'connecting'
        setProxyReady(false)
        statusRef.current = lostMudConnection ? 'disconnected' : 'error'
        setStatus(lostMudConnection ? 'disconnected' : 'error')
        setStatusDetail('Web connection lost. Reconnecting…')
        setIsHeaderVisible(true)
        triggerBufferRef.current = ''

        const delay = Math.min(
          WEBSOCKET_RECONNECT_INITIAL_DELAY_MS * 2 ** reconnectAttempt,
          WEBSOCKET_RECONNECT_MAX_DELAY_MS,
        )
        reconnectAttempt += 1
        reconnectTimer = setTimeout(connectWebSocket, delay)
      })

      socket.addEventListener('message', (event) => {
        const message = parseServerMessage(event.data)
        if (!message || message.type === 'heartbeat') {
          return
        }

        if (message.type === 'chat') {
          setChatOutput((current) =>
            trimTerminalOutputLines(
              `${message.reset ? '' : current}${normalizeTerminalText(message.text)}`,
              terminalHistoryLineLimitRef.current,
            ),
          )
          return
        }

        if (message.type === 'terminal') {
          const routedText = isStarWarsConnectionRef.current
            ? splitStarWarsCommunicationText(message.text)
            : { terminalText: message.text, chatText: '' }
          if (routedText.chatText) {
            const chatText = restoreStarWarsChatSpeaker(routedText.chatText, pendingStarWarsChatSpeakerRef.current)
            pendingStarWarsChatSpeakerRef.current = ''
            setChatOutput((current) =>
              trimTerminalOutputLines(
                `${current}${normalizeTerminalText(chatText)}`,
                terminalHistoryLineLimitRef.current,
              ),
            )
          } else if (isStarWarsConnectionRef.current) {
            pendingStarWarsChatSpeakerRef.current = getPossibleStarWarsChatSpeaker(routedText.terminalText)
          }
          if (!routedText.terminalText) {
            return
          }

          const shouldFollowOutput = terminalScrollRef.current?.isFollowing() ?? false
          if (!shouldFollowOutput) {
            setHasUnreadTerminalOutput(true)
          }

          const triggerResult = consumeTriggerText(routedText.terminalText, triggerBufferRef.current, triggersRef.current)
          triggerBufferRef.current = triggerResult.buffer
          for (const triggerCommand of triggerResult.commands) {
            dispatchInputText(triggerCommand, { rememberInHistory: false })
          }

          setTerminalOutput((current) =>
            trimTerminalOutputLines(
              `${current}${normalizeTerminalText(routedText.terminalText)}`,
              terminalHistoryLineLimitRef.current,
            ),
          )
          return
        }

        if (message.type === 'connection-status') {
          statusRef.current = message.status
          setStatus(message.status)
          setStatusDetail(message.detail)
          setIsHeaderVisible(message.status !== 'connected')

          if (message.status === 'connecting' || message.status === 'disconnected') {
            setMudState({})
            setCreationStep(null)
            creationStepRef.current = null
            if (message.status === 'connecting') creationConnectPendingRef.current = false
            if (message.status === 'disconnected' && !creationConnectPendingRef.current) {
              setIsCreationOpen(false)
              creationOpenRef.current = false
              creationLoginRef.current = null
            }
            setQuestNotifications([])
            lastQuestCompletionIdRef.current = null
            lastQuestAcceptanceIdRef.current = null
            setInfoModals([])
            lastInfoIdsRef.current = {}
            setLoreModals([])
            lastLoreResponseIdRef.current = null
            setHelpModal(null)
            lastHelpResponseIdRef.current = null
            setChatOutput('')
            pendingStarWarsChatSpeakerRef.current = ''
          }

          if (message.status === 'connected') {
            triggerBufferRef.current = ''
            terminalScrollRef.current?.jumpToBottom()
            setHasUnreadTerminalOutput(false)
            setTerminalOutput('Connected. Waiting for room text and MSDP updates...')
          } else {
            triggerBufferRef.current = ''
          }

          return
        }

        const creation = creationSessionEnabledRef.current ? parseCreationStep(message.state.characterCreation) : null
        if (creation && creation.id !== creationStepRef.current?.id) {
          const first = creationStepRef.current === null
          creationStepRef.current = creation
          if (creation.active) {
            setCreationStep(creation)
            if (creationLoginRef.current && !creationLoginRef.current.save) creationLoginRef.current = null
            if (first) { setIsCreationOpen(true); creationOpenRef.current = true }
            if (!creationOpenRef.current && creation.body) appendWindowOutput(creation.body)
          } else {
            setCreationStep(null)
            setIsCreationOpen(false)
            creationOpenRef.current = false
            if (creation.body) appendWindowOutput(creation.body)
            const login = creationLoginRef.current
            if (login?.save && creation.name && creation.state === 0) {
              setAutoLoginProfiles((current) => [...current.filter((profile) => !(profile.mudId === 'krynn' && profile.characterName.toLowerCase() === creation.name.toLowerCase())),
                { id: createAutomationId('login'), mudId: 'krynn', accountName: login.accountName, accountPassword: login.accountPassword, characterName: creation.name, autoLogin: true }])
            }
            creationLoginRef.current = null
          }
        }
        const acceptance = parseQuestAcceptance(message.state.questAccepted)
        if (acceptance && acceptance.id !== lastQuestAcceptanceIdRef.current) {
          lastQuestAcceptanceIdRef.current = acceptance.id
          if (clientSettingsRef.current.windows.questAcceptance) setQuestNotifications((current) => [...current, { kind: 'accepted', quest: acceptance }])
        }
        const completion = parseQuestCompletion(message.state.questComplete)
        if (completion && completion.id !== lastQuestCompletionIdRef.current) {
          lastQuestCompletionIdRef.current = completion.id
          if (clientSettingsRef.current.windows.questCompletion) setQuestNotifications((current) => [...current, { kind: 'complete', quest: completion }])
        }
        for (const [key, kind, value] of [['score', 'Score', message.state.scoreInfo], ['who', 'Who', message.state.whoInfo], ['loot', 'Loot', message.state.lootInfo]] as const) {
          const info = parseHelpInfo(value)
          if (info && info.id !== lastInfoIdsRef.current[key]) {
            lastInfoIdsRef.current[key] = info.id
            if (clientSettingsRef.current.windows[key]) setInfoModals((current) => [...current, { kind, info }])
            else appendWindowOutput(formatTextWindowOutput(info, kind))
          }
        }
        const loreResponse = parseHelpInfo(message.state.loreInfo)
        if (loreResponse && loreResponse.id !== lastLoreResponseIdRef.current) {
          lastLoreResponseIdRef.current = loreResponse.id
          if (clientSettingsRef.current.windows.lore) setLoreModals((current) => [...current, loreResponse])
          else appendWindowOutput(formatTextWindowOutput(loreResponse, 'Lore'))
        }
        const helpResponse = parseHelpInfo(message.state.helpInfo)
        if (helpResponse && helpResponse.id !== lastHelpResponseIdRef.current) {
          lastHelpResponseIdRef.current = helpResponse.id
          if (clientSettingsRef.current.windows.help) setHelpModal(helpResponse)
          else appendWindowOutput(formatTextWindowOutput(helpResponse, 'Help'))
        }
        setMudState((current) => ({ ...current, ...message.state, ...('clanProgress' in message.state ? { clanProgressReceivedAt: Date.now() } : {}) }))
      })
    }

    connectWebSocket()

    return () => {
      disposed = true
      stopHeartbeat()
      if (reconnectTimer) {
        clearTimeout(reconnectTimer)
      }
      socketRef.current?.close()
      socketRef.current = null
    }
  }, [appendWindowOutput, dispatchInputText])

  useLayoutEffect(() => {
    const viewport = terminalRef.current
    const content = terminalContentRef.current
    if (!viewport || !content) return
    const controller = createTerminalScrollController(viewport, content, {
      autoScrollEnabled: () => clientSettingsRef.current.terminal.autoScroll,
      onBottom: () => setHasUnreadTerminalOutput(false),
    })
    terminalScrollRef.current = controller
    return () => {
      controller.destroy()
      terminalScrollRef.current = null
    }
  }, [])

  // Reconcile after every commit, including command echo and layout settings.
  useLayoutEffect(() => {
    terminalScrollRef.current?.followOutput()
  })

  useLayoutEffect(() => {
    scrollTerminalElementToBottom(chatRef.current)
  }, [chatOutput])

  const bars = useMemo<BarConfig[]>(
    () => {
      const nextBars: BarConfig[] = []
      const opponentGaugeDataAvailable = hasCompleteCombatGaugeData(
        mudState.opponentHealth,
        mudState.opponentHealthMax,
      )
      const tankGaugeDataAvailable = hasCompleteCombatGaugeData(
        mudState.tankHealth,
        mudState.tankHealthMax,
      )

      if (clientSettings.layout.gauges.health.visible) {
        nextBars.push(
          buildHudBar({
          id: 'health',
          status,
          label: 'HP',
          value: mudState.health,
          max: mudState.healthMax,
          accentClass: 'bar-health',
            widthValue: getGaugeWidthValue(clientSettings.layout.gauges.health),
          }),
        )
      }

      if (clientSettings.layout.gauges.psp.visible) {
        nextBars.push(
          buildHudBar({
          id: 'psp',
          status,
          label: isStarWarsConnection ? 'Force Points' : 'PSP',
          value: mudState.psp,
          max: mudState.pspMax,
          accentClass: 'bar-psp',
            widthValue: getGaugeWidthValue(clientSettings.layout.gauges.psp),
          }),
        )
      }

      if (clientSettings.layout.gauges.movement.visible) {
        nextBars.push(
          buildHudBar({
          id: 'movement',
          status,
          label: 'Move',
          value: mudState.movement,
          max: mudState.movementMax,
          accentClass: 'bar-movement',
            widthValue: getGaugeWidthValue(clientSettings.layout.gauges.movement),
          }),
        )
      }

      if (clientSettings.layout.gauges.experience.visible) {
        nextBars.push(
          buildHudBar({
          id: 'experience',
          status,
          label: 'EXP',
          value: getExperienceProgress(mudState, isStarWarsConnection),
          max: mudState.experienceMax,
          accentClass: 'bar-exp',
            widthValue: getGaugeWidthValue(clientSettings.layout.gauges.experience),
          }),
        )
      }

      if (shouldRenderCombatGauge(clientSettings.layout.gauges.opponent.visibilityMode, opponentGaugeDataAvailable)) {
        nextBars.push(
          buildHudBar({
          id: 'opponent',
          status,
          label: mudState.opponentName?.trim() || 'Opp',
          value: mudState.opponentHealth,
          max: mudState.opponentHealthMax,
          accentClass: 'bar-opponent',
            widthValue: getGaugeWidthValue(clientSettings.layout.gauges.opponent),
          }),
        )
      }

      if (shouldRenderCombatGauge(clientSettings.layout.gauges.tank.visibilityMode, tankGaugeDataAvailable)) {
        nextBars.push(
          buildHudBar({
          id: 'tank',
          status,
          label: mudState.tankName?.trim() || 'Tank',
          value: mudState.tankHealth,
          max: mudState.tankHealthMax,
          accentClass: 'bar-tank',
            widthValue: getGaugeWidthValue(clientSettings.layout.gauges.tank),
          }),
        )
      }

      return nextBars
    },
    [clientSettings.layout.gauges, isStarWarsConnection, mudState, status],
  )

  const canConnect = proxyReady && status !== 'connecting'
  const connected = status === 'connected'
  const activeMsdpVariables = useMemo(() => normalizeMsdpVariableMap(clientSettings.msdp), [clientSettings.msdp])
  const terminalOutputStyle = useMemo<CSSProperties>(
    () => ({
      fontSize: `${clientSettings.terminal.fontSize}px`,
      lineHeight: clientSettings.terminal.lineHeight,
      whiteSpace: clientSettings.terminal.wrapLines ? 'pre-wrap' : 'pre',
      wordBreak: clientSettings.terminal.wrapLines ? 'break-word' : 'normal',
    }),
    [clientSettings.terminal.fontSize, clientSettings.terminal.lineHeight, clientSettings.terminal.wrapLines],
  )
  const terminalOutputHtml = useMemo(() => createAnsiConverter().toHtml(terminalOutput), [terminalOutput])
  const chatOutputHtml = useMemo(() => createAnsiConverter().toHtml(chatOutput), [chatOutput])
  const minimapStyle = useMemo<CSSProperties>(
    () => ({
      fontSize: `${clientSettings.minimap.fontSize}px`,
      height: `${clientSettings.minimap.paneHeight}rem`,
      minHeight: `${clientSettings.minimap.paneHeight}rem`,
    }),
    [clientSettings.minimap.fontSize, clientSettings.minimap.paneHeight],
  )
  const sidebarPanelStyle = useMemo<CSSProperties>(
    () => ({
      fontFamily: SIDEBAR_FONT_FAMILIES[clientSettings.sidebar.fontFamily],
      fontSize: `${clientSettings.sidebar.fontSize}px`,
    }),
    [clientSettings.sidebar.fontFamily, clientSettings.sidebar.fontSize],
  )
  const isMinimalistMode = clientSettings.layout.minimalistMode
  const chatPanePosition = selectedMudId === 'krynn' ? 'column' : clientSettings.layout.chatPanePosition
  const showStarWarsChatPane = (isStarWarsConnection || selectedMudId === 'krynn') && !isMinimalistMode
  const isChatPaneColumn = showStarWarsChatPane && chatPanePosition === 'column'
  const isChatPaneBelowSidebar = showStarWarsChatPane && chatPanePosition === 'below-sidebar'
  const layoutColumnOrder: LayoutColumnId[] = selectedMudId === 'krynn'
    ? clientSettings.layout.chatDock === 'left' ? ['chat', 'main', 'sidebar'] : ['main', 'chat', 'sidebar']
    : clientSettings.layout.columnOrder
  const layoutStyle = useMemo<
    CSSProperties & {
      '--layout-sidebar-width': string
      '--chat-pane-width': string
      '--chat-pane-height': string
      '--layout-columns'?: string
      '--layout-main-column'?: string
      '--layout-sidebar-column'?: string
      '--layout-chat-column'?: string
    }
  >(
    () => {
      const sidebarWidth =
        clientSettings.layout.sidebarWidthUnit === 'percent'
          ? `${clientSettings.layout.sidebarWidthPercent}%`
          : `${clientSettings.layout.sidebarWidthPixels}px`
      const chatWidth =
        clientSettings.layout.chatPaneWidthUnit === 'percent'
          ? `${clientSettings.layout.chatPaneWidthPercent}%`
          : `${clientSettings.layout.chatPaneWidthPixels}px`
      const chatHeight =
        clientSettings.layout.chatPaneHeightUnit === 'percent'
          ? `${clientSettings.layout.chatPaneHeightPercent}%`
          : `${clientSettings.layout.chatPaneHeightPixels}px`

      if (!isChatPaneColumn) {
        return {
          '--layout-sidebar-width': sidebarWidth,
          '--chat-pane-width': chatWidth,
          '--chat-pane-height': chatHeight,
        }
      }

      const columnWidth = (column: LayoutColumnId) => {
        if (column === 'main') {
          return 'minmax(0, 1fr)'
        }
        if (column === 'sidebar') {
          return 'minmax(0, var(--layout-sidebar-width))'
        }
        return isChatPaneCollapsed ? '2.2rem' : 'minmax(12rem, var(--chat-pane-width))'
      }

      return {
        '--layout-sidebar-width': sidebarWidth,
        '--chat-pane-width': chatWidth,
        '--chat-pane-height': chatHeight,
        '--layout-columns': layoutColumnOrder.map(columnWidth).join(' '),
        '--layout-main-column': String(layoutColumnOrder.indexOf('main') + 1),
        '--layout-sidebar-column': String(layoutColumnOrder.indexOf('sidebar') + 1),
        '--layout-chat-column': String(layoutColumnOrder.indexOf('chat') + 1),
      }
    },
    [
      clientSettings.layout.chatPaneHeightPercent,
      clientSettings.layout.chatPaneHeightPixels,
      clientSettings.layout.chatPaneHeightUnit,
      clientSettings.layout.chatPaneWidthPercent,
      clientSettings.layout.chatPaneWidthPixels,
      clientSettings.layout.chatPaneWidthUnit,
      clientSettings.layout.sidebarWidthPercent,
      clientSettings.layout.sidebarWidthPixels,
      clientSettings.layout.sidebarWidthUnit,
      isChatPaneCollapsed,
      isChatPaneColumn,
      layoutColumnOrder,
    ],
  )

  const asciiMapOutput = useMemo(() => buildAsciiMapOutput(mudState.minimap), [mudState.minimap])
  const isWildernessRoom = useMemo(() => isWildernessRoomVnum(mudState.roomVnum), [mudState.roomVnum])
  const activeGraphicMapData = useMemo(
    () => (isWildernessRoom ? mudState.wildernessGraphicMap ?? mudState.graphicMap : mudState.graphicMap),
    [isWildernessRoom, mudState.graphicMap, mudState.wildernessGraphicMap],
  )
  const graphicMap = useMemo(
    () => buildGraphicMap(activeGraphicMapData, isWildernessRoom ? undefined : mudState.minimap, isWildernessRoom),
    [activeGraphicMapData, isWildernessRoom, mudState.minimap],
  )
  const resolvedActiveMapTab = useMemo<MapPanelTabId>(
    () => visibleMapTabs.find((tab) => tab.id === activeMapTab)?.id ?? visibleMapTabs[0]?.id ?? activeMapTab,
    [activeMapTab, visibleMapTabs],
  )
  const resolvedActiveSidebarTab = useMemo<SidebarTabId>(
    () => visibleSidebarTabs.find((tab) => tab.id === activeSidebarTab)?.id ?? visibleSidebarTabs[0]?.id ?? activeSidebarTab,
    [activeSidebarTab, visibleSidebarTabs],
  )
  const activeMapPanel = useMemo(
    () => MAP_PANEL_TABS.find((tab) => tab.id === resolvedActiveMapTab) ?? MAP_PANEL_TABS[0],
    [resolvedActiveMapTab],
  )
  const selectedMudPreset = useMemo(
    () => uiSettings.connection.muds.find((mud) => mud.id === selectedMudId),
    [selectedMudId, uiSettings.connection.muds],
  )
  const selectedMudAutoLoginProfiles = useMemo(
    () => autoLoginProfiles.filter((profile) => profile.mudId === selectedMudId),
    [autoLoginProfiles, selectedMudId],
  )
  const showMapPanel = visibleMapTabs.length > 0
  const showSidebarPanel = visibleSidebarTabs.length > 0
  const showMinimalistConnectionBar = isMinimalistMode && !connected
  const showHeader = showMinimalistConnectionBar || (!isMinimalistMode && isHeaderVisible)
  const showBranding = !isMinimalistMode && isHeaderVisible
  const showAbilityScores = clientSettings.layout.playerInfoSections.abilityScores
  const showSavingThrows = clientSettings.layout.playerInfoSections.savingThrows
  const showCharacterName = clientSettings.layout.playerInfoSections.characterName
  const showRace = clientSettings.layout.playerInfoSections.race
  const showClassName = clientSettings.layout.playerInfoSections.className
  const showPosition = clientSettings.layout.playerInfoSections.position
  const showAttack = clientSettings.layout.playerInfoSections.attack
  const showArmorClass = clientSettings.layout.playerInfoSections.armorClass
  const showAlignment = clientSettings.layout.playerInfoSections.alignment
  const showMoney = clientSettings.layout.playerInfoSections.money
  const showPlayerInfoStats = showPosition || showAttack || showArmorClass || showAlignment || showMoney
  const chatPane = !showStarWarsChatPane ? null : isChatPaneCollapsed ? (
    <button
      type="button"
      className={`chat-pane-toggle chat-pane-toggle-${chatPanePosition}${isChatPaneColumn ? ' layout-column-chat' : ''}`}
      data-prevent-command-focus
      aria-expanded={false}
      aria-label="Show communication chat"
      onClick={() => setIsChatPaneCollapsed(false)}
    >
      {isChatPaneColumn ? '‹' : '⌃'}
      <span>Chat</span>
    </button>
  ) : (
    <section className={`panel chat-pane chat-pane-${chatPanePosition}${isChatPaneColumn ? ' layout-column-chat' : ''}`}>
      <div className="chat-pane-header">
        <h2>Chat</h2>
        <button
          type="button"
          className="chat-pane-collapse-button"
          data-prevent-command-focus
          aria-label="Hide communication chat"
          onClick={() => setIsChatPaneCollapsed(true)}
        >
          {isChatPaneColumn ? '›' : '⌄'}
        </button>
      </div>
      <div
        ref={chatRef}
        className="chat-output"
        data-prevent-command-focus
        aria-label="Communication chat"
        style={{ ...terminalOutputStyle, fontFamily: SIDEBAR_FONT_FAMILIES[clientSettings.layout.chatFontFamily], fontSize: `${clientSettings.layout.chatFontSize}px` }}
        dangerouslySetInnerHTML={{
          __html:
            chatOutputHtml ||
            '<span class="terminal-muted">No communication received yet.</span>',
        }}
      />
    </section>
  )
  const abilityScores = useMemo(
    () => [
      { label: 'STR', value: mudState.strength },
      { label: 'DEX', value: mudState.dexterity },
      { label: 'CON', value: mudState.constitution },
      { label: 'INT', value: mudState.intelligence },
      { label: 'WIS', value: mudState.wisdom },
      { label: 'CHA', value: mudState.charisma },
    ],
    [mudState.charisma, mudState.constitution, mudState.dexterity, mudState.intelligence, mudState.strength, mudState.wisdom],
  )
  const savingThrows = useMemo(
    () => [
      { label: 'Fort', value: mudState.fortitude },
      { label: 'Refl', value: mudState.reflex },
      { label: 'Will', value: mudState.willpower },
    ],
    [mudState.fortitude, mudState.reflex, mudState.willpower],
  )
  const characterHeading = useMemo(
    () => formatCharacterHeading(showCharacterName ? mudState.characterName : undefined, mudState.title),
    [mudState.characterName, mudState.title, showCharacterName],
  )
  const playerInfoSummary = useMemo(() => {
    const summaryParts = [
      mudState.level ? `Level ${mudState.level}` : undefined,
      showRace ? mudState.race : undefined,
      showClassName ? mudState.className : undefined,
    ].filter(Boolean)

    return summaryParts.join(' · ')
  }, [mudState.className, mudState.level, mudState.race, showClassName, showRace])
  const showCharacterHeading = showCharacterName || Boolean(mudState.title?.trim())

  useEffect(() => {
    if (!proxyReady) {
      return
    }

    focusCommandInput(commandInputRef.current)
  }, [connected, proxyReady])

  useEffect(() => {
    const hasOpenModal = () => Boolean(document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]'))
    let modalWasOpen = hasOpenModal()
    const observer = new MutationObserver(() => {
      const modalIsOpen = hasOpenModal()
      if (modalWasOpen && !modalIsOpen) focusCommandInput(commandInputRef.current)
      modalWasOpen = modalIsOpen
    })
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['open', 'role', 'aria-modal'] })
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (!connected) {
      return
    }

    function handlePointerDown(event: PointerEvent) {
      if (event.target === commandInputRef.current || shouldPreservePointerFocus(event.target)) {
        return
      }

      focusCommandInput(commandInputRef.current)
    }

    window.addEventListener('pointerdown', handlePointerDown)
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown)
    }
  }, [connected])

  useEffect(() => {
    if (!connected) {
      return
    }

    sendMessage({ type: 'msdp-config', msdpVariables: activeMsdpVariables, starWarsMode: isStarWarsConnection })
  }, [activeMsdpVariables, connected, isStarWarsConnection, sendMessage])

  useEffect(() => {
    if (!connected) {
      return
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented) {
        return
      }

      if (event.altKey || event.ctrlKey || event.metaKey) {
        return
      }

      if (shouldIgnoreKeyBindingTarget(event.target, commandInputRef.current)) {
        return
      }

      const keyBinding = clientSettings.keyBindings.find(
        (binding) => binding.enabled && binding.code === event.code && binding.command.trim(),
      )
      if (!keyBinding) {
        return
      }

      event.preventDefault()
      setHistoryIndex(null)
      setHistoryDraft('')
      setCommand('')
      dispatchInputText(keyBinding.command)
      focusCommandInput(commandInputRef.current)
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [clientSettings.keyBindings, connected, dispatchInputText])

  function handleConnectionSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (connected) {
      sendMessage({ type: 'disconnect' })
      return
    }

    if (shouldOfferAutoLogin(selectedMudId, clientSettings.connection.autoLoginEnabled)) {
      setIsAutoLoginDialogOpen(true)
      setIsAutoLoginEditorOpen(false)
      setEditingAutoLoginProfile(null)
      return
    }

    startMudConnection()
  }

  function startMudConnection(profile?: AutoLoginProfile) {
    creationSessionEnabledRef.current = creationConnectPendingRef.current
    setIsAutoLoginDialogOpen(false)
    setIsAutoLoginEditorOpen(false)
    setEditingAutoLoginProfile(null)

    statusRef.current = 'connecting'
    setStatus('connecting')
    setStatusDetail(`Connecting to ${host}:${port}...`)
    sendMessage({ type: 'connect', host, port, msdpVariables: activeMsdpVariables, starWarsMode: isStarWarsConnection })
    if (profile?.autoLogin) {
      sendMessage({
        type: 'auto-login',
        accountName: profile.accountName,
        accountPassword: profile.accountPassword,
        characterName: profile.characterName,
      })
    }
  }

  function beginCharacterCreation() {
    const profile = selectedMudAutoLoginProfiles[0]
    setCreationAccount(profile?.accountName ?? '')
    setCreationPassword(profile?.accountPassword ?? '')
    setSaveCreationLogin(false)
    setIsCreateAccountFormOpen(true)
  }

  function connectForCharacterCreation() {
    const accountName = creationAccount.trim()
    if (!accountName || !creationPassword || /[\r\n]/.test(accountName + creationPassword)) return
    creationConnectPendingRef.current = true
    creationLoginRef.current = { accountName, accountPassword: creationPassword, save: saveCreationLogin }
    creationStepRef.current = null
    setCreationStep(null)
    startMudConnection()
    setIsCreateAccountFormOpen(false)
    setIsCreationOpen(true)
    creationOpenRef.current = true
    sendMessage({ type: 'create-character', accountName, accountPassword: creationPassword })
    setCreationPassword('')
  }

  function beginAutoLoginProfileEdit(profile?: AutoLoginProfile) {
    setEditingAutoLoginProfile(
      profile ?? {
        id: createAutomationId('login'),
        mudId: selectedMudId === 'starwars' || selectedMudId === 'faerun' ? selectedMudId : 'krynn',
        accountName: '',
        accountPassword: '',
        characterName: '',
        autoLogin: true,
      },
    )
    setIsAutoLoginEditorOpen(true)
  }

  function saveAutoLoginProfile() {
    const profile = editingAutoLoginProfile
    if (!profile) {
      return
    }

    if (!profile.accountName.trim() || !profile.accountPassword || !profile.characterName.trim()) {
      setAutomationNotice({ kind: 'error', text: 'Account name, password, and character name are required.' })
      return
    }

    setAutoLoginProfiles((current) => {
      const index = current.findIndex((entry) => entry.id === profile.id)
      const savedProfile = {
        ...profile,
        accountName: profile.accountName.trim(),
        characterName: profile.characterName.trim(),
      }
      return index === -1
        ? [...current, savedProfile]
        : current.map((entry, entryIndex) => (entryIndex === index ? savedProfile : entry))
    })
    setAutomationNotice(null)
    setIsAutoLoginEditorOpen(false)
    setEditingAutoLoginProfile(null)
  }

  function deleteAutoLoginProfile(profileId: string) {
    setAutoLoginProfiles((current) => current.filter((profile) => profile.id !== profileId))
    setAutomationNotice(null)
  }

  function handleMudPresetChange(mudId: string) {
    setSelectedMudId(mudId)
    if (mudId === CUSTOM_MUD_VALUE) {
      return
    }

    const preset = uiSettings.connection.muds.find((mud) => mud.id === mudId)
    if (!preset) {
      return
    }

    setHost(preset.host)
    setPort(preset.port)
  }

  function handleHostChange(nextHost: string) {
    setHost(nextHost)
    setSelectedMudId(
      findMatchingMudPresetId(uiSettings.connection.muds, nextHost, port) ?? CUSTOM_MUD_VALUE,
    )
  }

  function handlePortChange(nextPort: number) {
    setPort(nextPort)
    setSelectedMudId(
      findMatchingMudPresetId(uiSettings.connection.muds, host, nextPort) ?? CUSTOM_MUD_VALUE,
    )
  }

  function handleCommandSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (!connected) {
      return
    }

    const trimmedCommand = command.trim()

    setHistoryIndex(null)
    setHistoryDraft('')

    if (!trimmedCommand) {
      sendInputLine('')
    } else {
      dispatchInputText(command)
    }

    setCommand('')
    focusCommandInput(commandInputRef.current)
  }

  function handleCommandKeyDown(event: ReactKeyboardEvent<HTMLInputElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey) {
      return
    }

    if (event.key === 'Tab') {
      const prefix = command.trim().toLowerCase()
      if (!prefix) {
        return
      }

      const matchingCommands = commandHistory.filter((entry) =>
        entry.trim().toLowerCase().startsWith(prefix),
      )
      if (matchingCommands.length === 0) {
        return
      }

      event.preventDefault()
      const completedCommand = matchingCommands[matchingCommands.length - 1]
      setCommand(completedCommand)
      setHistoryIndex(null)
      setHistoryDraft(completedCommand)
      return
    }

    if (event.key === 'ArrowUp') {
      if (commandHistory.length === 0) {
        return
      }

      event.preventDefault()
      // Keep the original typed prefix while stepping through matching entries.
      const draft = historyIndex === null ? command : historyDraft
      const prefix = draft.trim().toLowerCase()
      const start = historyIndex === null ? commandHistory.length : historyIndex
      for (let index = start - 1; index >= 0; index--) {
        if (commandHistory[index].trim().toLowerCase().startsWith(prefix)) {
          if (historyIndex === null) setHistoryDraft(draft)
          setHistoryIndex(index)
          setCommand(commandHistory[index])
          break
        }
      }
      return
    }

    if (event.key !== 'ArrowDown' || historyIndex === null) {
      return
    }

    event.preventDefault()
    const prefix = historyDraft.trim().toLowerCase()
    for (let index = historyIndex + 1; index < commandHistory.length; index++) {
      if (commandHistory[index].trim().toLowerCase().startsWith(prefix)) {
        setHistoryIndex(index)
        setCommand(commandHistory[index])
        return
      }
    }

    setHistoryIndex(null)
    setCommand(historyDraft)
  }

  function updateAlias(aliasId: string, updates: Partial<AliasDefinition>) {
    setAliases((current) => current.map((alias) => (alias.id === aliasId ? { ...alias, ...updates } : alias)))
  }

  function updateTrigger(triggerId: string, updates: Partial<TriggerDefinition>) {
    setTriggers((current) =>
      current.map((trigger) => (trigger.id === triggerId ? { ...trigger, ...updates } : trigger)),
    )
  }

  function updateKeyBinding(keyBindingId: string, updates: Partial<KeyBindingDefinition>) {
    setClientSettings((current) => ({
      ...current,
      keyBindings: current.keyBindings.map((binding) =>
        binding.id === keyBindingId
          ? {
              ...binding,
              ...updates,
              command: updates.command !== undefined ? updates.command : binding.command,
            }
          : binding,
      ),
    }))
    setAutomationNotice(null)
  }

  function updateWindowPreferences(updates: Partial<WindowPreferences>) {
    const windows = { ...clientSettingsRef.current.windows, ...updates }
    // Help/lore output is captured by the server; restore any pending content
    // before hiding these windows. Quest events already retain terminal output.
    if (!windows.help && helpModal) {
      appendWindowOutput(formatTextWindowOutput(helpModal, 'Help'))
      setHelpModal(null)
    }
    if (!windows.lore && loreModals.length) {
      loreModals.forEach((lore) => appendWindowOutput(formatTextWindowOutput(lore, 'Lore')))
      setLoreModals([])
    }
    infoModals.filter(({ kind }) => !windows[kind === 'Score' ? 'score' : kind === 'Who' ? 'who' : 'loot']).forEach(({ info, kind }) => appendWindowOutput(formatTextWindowOutput(info, kind)))
    setInfoModals((current) => current.filter(({ kind }) => windows[kind === 'Score' ? 'score' : kind === 'Who' ? 'who' : 'loot']))
    setQuestNotifications((current) => current.filter((notice) => windows[notice.kind === 'accepted' ? 'questAcceptance' : 'questCompletion']))
    const next = { ...clientSettingsRef.current, windows }
    clientSettingsRef.current = next
    setClientSettings(next)
  }

  function toggleAutomationMenu(menuId: AutomationMenuId) {
    setOpenAutomationMenu((current) => (current === menuId ? null : menuId))
  }

  function handleAddAlias() {
    setAliases((current) => [createEmptyAlias(), ...current])
    setAutomationNotice(null)
  }

  function handleAddTrigger() {
    setTriggers((current) => [createEmptyTrigger(), ...current])
    setAutomationNotice(null)
  }

  function handleAddKeyBinding() {
    setClientSettings((current) => ({
      ...current,
      keyBindings: [createEmptyKeyBinding(), ...current.keyBindings],
    }))
    setAutomationNotice(null)
  }

  function handleResetKeyBindings() {
    setClientSettings((current) => ({
      ...current,
      keyBindings: getDefaultKeyBindings(),
    }))
    setAutomationNotice({
      kind: 'success',
      text: 'Restored the default numpad movement and look key bindings.',
    })
  }

  function handleKeyBindingCapture(event: ReactKeyboardEvent<HTMLInputElement>, keyBindingId: string) {
    if (event.key === 'Tab') {
      return
    }

    event.preventDefault()
    event.stopPropagation()

    if (event.key === 'Escape') {
      event.currentTarget.blur()
      return
    }

    if (event.key === 'Backspace' || event.key === 'Delete') {
      updateKeyBinding(keyBindingId, { code: '', key: '' })
      return
    }

    const nextCode = event.code
    if (!nextCode) {
      return
    }

    setClientSettings((current) => ({
      ...current,
      keyBindings: current.keyBindings.map((binding) => {
        if (binding.id === keyBindingId) {
          return {
            ...binding,
            code: nextCode,
            key: event.key,
          }
        }

        if (binding.code === nextCode) {
          return {
            ...binding,
            code: '',
            key: '',
          }
        }

        return binding
      }),
    }))
    setAutomationNotice(null)
  }

  function updateTerminalSettings(updates: Partial<ClientSettings['terminal']>) {
    const normalizedUpdates = {
      ...updates,
      ...(updates.maxHistoryLines !== undefined
        ? { maxHistoryLines: clampTerminalHistoryLines(updates.maxHistoryLines) }
        : {}),
    }

    setClientSettings((current) => ({
      ...current,
      terminal: {
        ...current.terminal,
        ...normalizedUpdates,
      },
    }))

    if (normalizedUpdates.maxHistoryLines !== undefined) {
      const maxHistoryLines = normalizedUpdates.maxHistoryLines
      terminalHistoryLineLimitRef.current = maxHistoryLines
      setTerminalOutput((current) => trimTerminalOutputLines(current, maxHistoryLines))
    }

    setAutomationNotice(null)
  }

  function updateMinimapSettings(updates: Partial<ClientSettings['minimap']>) {
    let nextMapTab: MapPanelTabId | null = null

    setClientSettings((current) => {
      const nextSettings = normalizeClientSettings({
        ...current,
        minimap: {
          ...current.minimap,
          ...updates,
        },
      })

      if (updates.defaultMapType !== undefined) {
        nextMapTab = getDefaultMapPanelTab(nextSettings)
      }

      return nextSettings
    })

    if (nextMapTab) {
      setActiveMapTab(nextMapTab)
    }

    setAutomationNotice(null)
  }

  function updateSidebarSettings(updates: Partial<ClientSettings['sidebar']>) {
    setClientSettings((current) => ({
      ...current,
      sidebar: {
        ...current.sidebar,
        ...updates,
      },
    }))
    setAutomationNotice(null)
  }

  function updateConnectionSettings(updates: Partial<ClientSettings['connection']>) {
    setClientSettings((current) => {
      const nextSettings = normalizeClientSettings({
        ...current,
        connection: {
          ...current.connection,
          ...updates,
        },
      })
      const connectionDefaults = resolveConnectionDefaults(uiSettings, nextSettings)
      setHost(connectionDefaults.host)
      setPort(connectionDefaults.port)
      setSelectedMudId(connectionDefaults.selectedMudId)
      return nextSettings
    })
    setAutomationNotice(null)
  }

  function updateLayoutSettings(updates: Partial<ClientSettings['layout']>) {
    setClientSettings((current) => ({
      ...current,
      layout: {
        ...current.layout,
        ...updates,
      },
    }))
    setAutomationNotice(null)
  }

  function updateSidebarWidthUnit(sidebarWidthUnit: SidebarWidthUnit) {
    updateLayoutSettings({ sidebarWidthUnit })
  }

  function updateSidebarWidthPercent(sidebarWidthPercent: number) {
    updateLayoutSettings({ sidebarWidthPercent: clampSidebarWidthPercent(sidebarWidthPercent) })
  }

  function updateSidebarWidthPixels(sidebarWidthPixels: number) {
    updateLayoutSettings({ sidebarWidthPixels: clampSidebarWidthPixels(sidebarWidthPixels) })
  }

  function updateChatPaneWidthUnit(chatPaneWidthUnit: SidebarWidthUnit) {
    updateLayoutSettings({ chatPaneWidthUnit })
  }

  function updateChatPaneWidthPercent(chatPaneWidthPercent: number) {
    updateLayoutSettings({ chatPaneWidthPercent: clampChatPaneWidthPercent(chatPaneWidthPercent) })
  }

  function updateChatPaneWidthPixels(chatPaneWidthPixels: number) {
    updateLayoutSettings({ chatPaneWidthPixels: clampChatPaneWidthPixels(chatPaneWidthPixels) })
  }

  function updateChatPaneHeightUnit(chatPaneHeightUnit: SidebarWidthUnit) {
    updateLayoutSettings({ chatPaneHeightUnit })
  }

  function updateChatPaneHeightPercent(chatPaneHeightPercent: number) {
    updateLayoutSettings({ chatPaneHeightPercent: clampChatPaneHeightPercent(chatPaneHeightPercent) })
  }

  function updateChatPaneHeightPixels(chatPaneHeightPixels: number) {
    updateLayoutSettings({ chatPaneHeightPixels: clampChatPaneHeightPixels(chatPaneHeightPixels) })
  }

  function updateLayoutColumnPosition(column: LayoutColumnId, position: LayoutColumnPosition) {
    setClientSettings((current) => {
      const columnOrder = normalizeLayoutColumnOrder(current.layout.columnOrder)
      const currentIndex = columnOrder.indexOf(column)
      const targetIndex = LAYOUT_COLUMN_POSITION_OPTIONS.findIndex((option) => option.value === position)
      const swappedColumn = columnOrder[targetIndex]
      columnOrder[currentIndex] = swappedColumn
      columnOrder[targetIndex] = column

      return {
        ...current,
        layout: {
          ...current.layout,
          columnOrder,
        },
      }
    })
    setAutomationNotice(null)
  }

  function updateLayoutGaugeSettings(
    gaugeId: GaugeId,
    updates: Partial<StandardGaugeSettings & CombatGaugeSettings>,
  ) {
    setClientSettings((current) =>
      normalizeClientSettings({
        ...current,
        layout: {
          ...current.layout,
          gauges: {
            ...current.layout.gauges,
            [gaugeId]: {
              ...current.layout.gauges[gaugeId],
              ...updates,
            },
          },
        },
      }),
    )
    setAutomationNotice(null)
  }

  function updateGaugeVisibility(gaugeId: StandardGaugeId, visible: boolean) {
    updateLayoutGaugeSettings(gaugeId, { visible })
  }

  function updateCombatGaugeVisibilityMode(gaugeId: CombatGaugeId, visibilityMode: GaugeVisibilityMode) {
    updateLayoutGaugeSettings(gaugeId, { visibilityMode })
  }

  function updateGaugeWidthUnit(gaugeId: GaugeId, widthUnit: SidebarWidthUnit) {
    updateLayoutGaugeSettings(gaugeId, { widthUnit })
  }

  function updateGaugeWidthPercent(gaugeId: GaugeId, widthPercent: number) {
    updateLayoutGaugeSettings(gaugeId, { widthPercent: clampGaugeWidthPercent(widthPercent) })
  }

  function updateGaugeWidthPixels(gaugeId: GaugeId, widthPixels: number) {
    updateLayoutGaugeSettings(gaugeId, { widthPixels: clampGaugeWidthPixels(widthPixels) })
  }

  function updateLayoutMapPanelVisibility(panelId: MapPanelTabId, visible: boolean) {
    setClientSettings((current) => ({
      ...current,
      layout: {
        ...current.layout,
        mapPanels: {
          ...current.layout.mapPanels,
          [panelId]: visible,
        },
      },
    }))
    setAutomationNotice(null)
  }

  function updateLayoutSidebarTabVisibility(tabId: SidebarTabId, visible: boolean) {
    setClientSettings((current) => ({
      ...current,
      layout: {
        ...current.layout,
        sidebarTabs: {
          ...current.layout.sidebarTabs,
          [tabId]: visible,
        },
      },
    }))
    setAutomationNotice(null)
  }

  function updateLayoutPlayerInfoSectionVisibility(sectionId: PlayerInfoSectionId, visible: boolean) {
    setClientSettings((current) => ({
      ...current,
      layout: {
        ...current.layout,
        playerInfoSections: {
          ...current.layout.playerInfoSections,
          [sectionId]: visible,
        },
      },
    }))
    setAutomationNotice(null)
  }

  function setAllLayoutVisibility(visible: boolean) {
    setClientSettings((current) => ({
      ...current,
      layout: {
        ...current.layout,
        gauges: {
          health: { ...current.layout.gauges.health, visible },
          psp: { ...current.layout.gauges.psp, visible },
          movement: { ...current.layout.gauges.movement, visible },
          experience: { ...current.layout.gauges.experience, visible },
          opponent: {
            ...current.layout.gauges.opponent,
            visibilityMode: visible ? 'combat' : 'never',
          },
          tank: {
            ...current.layout.gauges.tank,
            visibilityMode: visible ? 'combat' : 'never',
          },
        },
        mapPanels: {
          graphic: visible,
          graphicLegend: visible,
          ascii: visible,
          asciiLegend: visible,
        },
        sidebarTabs: {
          clan: visible,
          roomContents: visible,
          character: visible,
          gear: visible,
          quests: visible,
          group: visible,
          affects: visible,
        },
        playerInfoSections: {
          characterName: visible,
          race: visible,
          className: visible,
          abilityScores: visible,
          savingThrows: visible,
          position: visible,
          attack: visible,
          armorClass: visible,
          alignment: visible,
          money: visible,
        },
      },
    }))
    setAutomationNotice(null)
  }

  function updateMsdpVariable(key: MsdpVariableKey, nextValue: string) {
    setClientSettings((current) => ({
      ...current,
      msdp: {
        ...current.msdp,
        [key]: nextValue,
      },
    }))
    setAutomationNotice(null)
  }

  function handleConfigExport() {
    downloadJsonFile('luminari-web-client-config.json', {
      type: 'luminari-web-client-config',
      version: CLIENT_CONFIG_EXPORT_VERSION,
      settings: normalizeClientSettings(clientSettings),
      aliases,
      triggers,
    })
    setOpenAutomationMenu(null)
    setAutomationNotice({
      kind: 'success',
      text: `Saved settings, ${aliases.length} alias${pluralize(aliases.length)}, and ${triggers.length} trigger${pluralize(triggers.length)} to file.`,
    })
  }

  async function handleConfigImport(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) {
      return
    }

    try {
      const importedConfig = parseClientConfigImport(await file.text(), clientSettings, aliases, triggers)
      updateWindowPreferences(importedConfig.settings.windows)
      clientSettingsRef.current = importedConfig.settings
      setClientSettings(importedConfig.settings)
      const connectionDefaults = resolveConnectionDefaults(uiSettings, importedConfig.settings)
      setHost(connectionDefaults.host)
      setPort(connectionDefaults.port)
      setSelectedMudId(connectionDefaults.selectedMudId)
      terminalHistoryLineLimitRef.current = importedConfig.settings.terminal.maxHistoryLines
      setTerminalOutput((current) => trimTerminalOutputLines(current, importedConfig.settings.terminal.maxHistoryLines))
      setActiveSidebarTab(getDefaultSidebarTab(importedConfig.settings, isStarWarsConnection))
      setActiveMapTab(getDefaultMapPanelTab(importedConfig.settings))
      setAliases(importedConfig.aliases)
      setTriggers(importedConfig.triggers)
      setOpenAutomationMenu(null)
      setAutomationNotice({
        kind: 'success',
        text: `Loaded settings, ${importedConfig.aliases.length} alias${pluralize(importedConfig.aliases.length)}, and ${importedConfig.triggers.length} trigger${pluralize(importedConfig.triggers.length)} from ${file.name}.`,
      })
    } catch (error) {
      setAutomationNotice({
        kind: 'error',
        text: error instanceof Error ? error.message : 'Failed to load configuration.',
      })
    }
  }

  function handleTerminalClick(event: ReactMouseEvent<HTMLDivElement>) {
    if (!connected || event.button !== 0 || hasExpandedSelection()) {
      return
    }

    focusCommandInput(commandInputRef.current)
  }

  function handleUnreadTerminalOutputClick() {
    terminalScrollRef.current?.jumpToBottom()
    setHasUnreadTerminalOutput(false)
    focusCommandInput(commandInputRef.current)
  }

  return (
    <div className={`app-shell${isMinimalistMode ? ' app-shell-minimalist' : ''}`}>
      <div ref={menuBarRef} className="window-menu-bar panel" data-prevent-command-focus>
        <div className="window-menu-links" role="menubar" aria-label="Window menu">
          {selectedMudId === 'krynn' && creationStep ? <button type="button" className="window-menu-link" onClick={() => { setIsCreationOpen(true); creationOpenRef.current = true }}>Character creation</button> : null}
          {connected && !isMinimalistMode ? (
            <button type="button" className="window-menu-link" onClick={() => setIsHeaderVisible((current) => !current)}>
              {isHeaderVisible ? 'Hide Header' : 'Show Header'}
            </button>
          ) : null}

          {selectedMudId === 'krynn' ? <div className="window-menu-item">
            <button type="button" className={`window-menu-link${openAutomationMenu === 'windows' ? ' window-menu-link-open' : ''}`}
              aria-expanded={openAutomationMenu === 'windows'} aria-controls="output-windows-menu"
              onClick={() => toggleAutomationMenu('windows')}>Windows</button>
            {openAutomationMenu === 'windows' ? <div id="output-windows-menu" className="window-menu-dropdown output-windows-menu">
              <OutputWindowsControls windows={clientSettings.windows} onChange={updateWindowPreferences} />
            </div> : null}
          </div> : null}

          <div className="window-menu-item">
            <button
              type="button"
              className={`window-menu-link${openAutomationMenu === 'aliases' ? ' window-menu-link-open' : ''}`}
              aria-expanded={openAutomationMenu === 'aliases'}
              onClick={() => toggleAutomationMenu('aliases')}
            >
              Aliases
            </button>

            {openAutomationMenu === 'aliases' ? (
              <div className="window-menu-dropdown">
                <div className="automation-menu-content">
                  <div className="automation-section-header">
                    <div>
                      <h3>Aliases</h3>
                      <p>Literal aliases match the command name and put remaining text into %1.</p>
                    </div>

                    <div className="automation-actions">
                      <button type="button" onClick={handleAddAlias}>
                        Add
                      </button>
                    </div>
                  </div>

                  <p className="automation-menu-help">
                    Use <code>*</code> as a wildcard and <code>%1</code> through <code>%9</code> in expansions.
                  </p>

                  {aliases.length === 0 ? (
                    <p className="automation-empty">No aliases saved yet.</p>
                  ) : (
                    <div className="automation-list">
                      {aliases.map((alias) => (
                        <div key={alias.id} className="automation-item">
                          <div className="automation-item-header">
                            <label className="automation-toggle">
                              <input
                                type="checkbox"
                                checked={alias.enabled}
                                onChange={(event) => updateAlias(alias.id, { enabled: event.target.checked })}
                              />
                              <span>{alias.enabled ? 'Enabled' : 'Disabled'}</span>
                            </label>

                            <button
                              type="button"
                              className="automation-delete"
                              onClick={() => setAliases((current) => current.filter((entry) => entry.id !== alias.id))}
                            >
                              Delete
                            </button>
                          </div>

                          <div className="automation-fields">
                            <label>
                              <span>Pattern</span>
                              <input
                                value={alias.pattern}
                                onChange={(event) => updateAlias(alias.id, { pattern: event.target.value })}
                                placeholder="k *"
                              />
                            </label>

                            <label>
                              <span>Expansion</span>
                              <textarea
                                rows={2}
                                value={alias.expansion}
                                onChange={(event) => updateAlias(alias.id, { expansion: event.target.value })}
                                placeholder="kill %1"
                              />
                            </label>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : null}
          </div>

          <div className="window-menu-item">
            <button
              type="button"
              className={`window-menu-link${openAutomationMenu === 'triggers' ? ' window-menu-link-open' : ''}`}
              aria-expanded={openAutomationMenu === 'triggers'}
              onClick={() => toggleAutomationMenu('triggers')}
            >
              Triggers
            </button>

            {openAutomationMenu === 'triggers' ? (
              <div className="window-menu-dropdown">
                <div className="automation-menu-content">
                  <div className="automation-section-header">
                    <div>
                      <h3>Triggers</h3>
                      <p>Literal trigger patterns match anywhere in a line; wildcards let you capture text.</p>
                    </div>

                    <div className="automation-actions">
                      <button type="button" onClick={handleAddTrigger}>
                        Add
                      </button>
                    </div>
                  </div>

                  <p className="automation-menu-help">
                    Use <code>*</code> as a wildcard and <code>%1</code> through <code>%9</code> in actions.
                  </p>

                  {triggers.length === 0 ? (
                    <p className="automation-empty">No triggers saved yet.</p>
                  ) : (
                    <div className="automation-list">
                      {triggers.map((trigger) => (
                        <div key={trigger.id} className="automation-item">
                          <div className="automation-item-header">
                            <label className="automation-toggle">
                              <input
                                type="checkbox"
                                checked={trigger.enabled}
                                onChange={(event) => updateTrigger(trigger.id, { enabled: event.target.checked })}
                              />
                              <span>{trigger.enabled ? 'Enabled' : 'Disabled'}</span>
                            </label>

                            <button
                              type="button"
                              className="automation-delete"
                              onClick={() => setTriggers((current) => current.filter((entry) => entry.id !== trigger.id))}
                            >
                              Delete
                            </button>
                          </div>

                          <div className="automation-fields">
                            <label>
                              <span>Pattern</span>
                              <input
                                value={trigger.pattern}
                                onChange={(event) => updateTrigger(trigger.id, { pattern: event.target.value })}
                                placeholder="* tells you '*'"
                              />
                            </label>

                            <label>
                              <span>Action</span>
                              <textarea
                                rows={2}
                                value={trigger.action}
                                onChange={(event) => updateTrigger(trigger.id, { action: event.target.value })}
                                placeholder="tell %1 Thanks for the message."
                              />
                            </label>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : null}
          </div>

          <div className="window-menu-item">
            <button
              type="button"
              className={`window-menu-link${openAutomationMenu === 'keyBindings' ? ' window-menu-link-open' : ''}`}
              aria-expanded={openAutomationMenu === 'keyBindings'}
              onClick={() => toggleAutomationMenu('keyBindings')}
            >
              Key Bindings
            </button>

            {openAutomationMenu === 'keyBindings' ? (
              <div className="window-menu-dropdown">
                <div className="automation-menu-content">
                  <div className="automation-section-header">
                    <div>
                      <h3>Key Bindings</h3>
                      <p>Map keys to commands that are sent while you are connected.</p>
                    </div>

                    <div className="automation-actions">
                      <button type="button" onClick={handleAddKeyBinding}>
                        Add
                      </button>
                      <button type="button" onClick={handleResetKeyBindings}>
                        Reset
                      </button>
                    </div>
                  </div>

                  <p className="automation-menu-help">
                    Click a key field and press a key to capture it. Backspace or Delete clears a key.
                  </p>

                  {clientSettings.keyBindings.length === 0 ? (
                    <p className="automation-empty">No key bindings saved yet.</p>
                  ) : (
                    <div className="automation-list">
                      {clientSettings.keyBindings.map((binding) => (
                        <div key={binding.id} className="automation-item">
                          <div className="automation-item-header">
                            <label className="automation-toggle">
                              <input
                                type="checkbox"
                                checked={binding.enabled}
                                onChange={(event) => updateKeyBinding(binding.id, { enabled: event.target.checked })}
                              />
                              <span>{binding.enabled ? 'Enabled' : 'Disabled'}</span>
                            </label>

                            <button
                              type="button"
                              className="automation-delete"
                              onClick={() =>
                                setClientSettings((current) => ({
                                  ...current,
                                  keyBindings: current.keyBindings.filter((entry) => entry.id !== binding.id),
                                }))
                              }
                            >
                              Delete
                            </button>
                          </div>

                          <div className="key-binding-fields">
                            <label>
                              <span>Key</span>
                              <input
                                className="key-binding-key-input"
                                value={formatKeyBindingLabel(binding)}
                                onKeyDown={(event) => handleKeyBindingCapture(event, binding.id)}
                                onFocus={(event) => event.currentTarget.select()}
                                readOnly
                                aria-label={`Key for command ${binding.command || 'without command'}`}
                              />
                            </label>

                            <label>
                              <span>Command</span>
                              <input
                                value={binding.command}
                                onChange={(event) => updateKeyBinding(binding.id, { command: event.target.value })}
                                placeholder="look"
                              />
                            </label>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : null}
          </div>

          <div className="window-menu-item">
            <button
              type="button"
              className={`window-menu-link${openAutomationMenu === 'msdpVars' ? ' window-menu-link-open' : ''}`}
              aria-expanded={openAutomationMenu === 'msdpVars'}
              onClick={() => toggleAutomationMenu('msdpVars')}
            >
              MSDP Vars
            </button>

            {openAutomationMenu === 'msdpVars' ? (
              <div className="window-menu-dropdown">
                <div className="automation-menu-content">
                  <div className="automation-section-header">
                    <div>
                      <h3>MSDP Vars</h3>
                      <p>Rename the MSDP variable names this client requests and parses.</p>
                    </div>
                  </div>

                  <p className="automation-menu-help">
                    These mappings are saved with your client settings and sent to the proxy when you connect.
                  </p>

                  <div className="settings-list">
                    {MSDP_VARIABLE_GROUPS.map((group) => (
                      <section key={group.title} className="settings-group">
                        <div className="settings-group-header">
                          <h4>{group.title}</h4>
                          <p>{group.description}</p>
                        </div>

                        <div className="msdp-vars-grid">
                          {group.fields.map((field) => (
                            <label key={field.key}>
                              <span>{field.label}</span>
                              <input
                                value={clientSettings.msdp[field.key]}
                                onChange={(event) => updateMsdpVariable(field.key, event.target.value)}
                                placeholder={defaultMsdpVariables[field.key]}
                              />
                            </label>
                          ))}
                        </div>
                      </section>
                    ))}
                  </div>
                </div>
              </div>
            ) : null}
          </div>

          <div className="window-menu-item">
            <button
              type="button"
              className={`window-menu-link${openAutomationMenu === 'layout' ? ' window-menu-link-open' : ''}`}
              aria-expanded={openAutomationMenu === 'layout'}
              onClick={() => toggleAutomationMenu('layout')}
            >
              Layout
            </button>

            {openAutomationMenu === 'layout' ? (
              <div className="window-menu-dropdown">
                <div className="automation-menu-content">
                  <div className="automation-section-header">
                    <div>
                      <h3>Layout</h3>
                      <p>Choose which map views, sidebar tabs, and player info details remain visible in the client.</p>
                    </div>

                    <div className="automation-actions">
                      <button type="button" onClick={() => setAllLayoutVisibility(true)}>
                        All on
                      </button>
                      <button type="button" onClick={() => setAllLayoutVisibility(false)}>
                        All off
                      </button>
                    </div>
                  </div>

                  <div className="settings-list">
                    <section className="settings-group">
                      <div className="settings-group-header">
                        <h4>Screen layout</h4>
                        <p>Hide the header, sidebar panels, and gauges so small screens can focus on the main output.</p>
                      </div>

                      <div className="settings-toggle-list">
                        <label className="automation-toggle">
                          <input
                            type="checkbox"
                            checked={clientSettings.layout.minimalistMode}
                            onChange={(event) => updateLayoutSettings({ minimalistMode: event.target.checked })}
                          />
                          <span>Minimalist mode</span>
                        </label>
                      </div>
                    </section>

                    {isStarWarsConnection || selectedMudId === 'krynn' ? (
                      <section className="settings-group">
                        <div className="settings-group-header">
                          <h4>Chat pane</h4>
                          <p>Choose where chat appears and adjust its font and size.</p>
                        </div>

                        <div className="settings-fields">
                          {selectedMudId === 'krynn' ? <label><span>Dock</span><select value={clientSettings.layout.chatDock} onChange={(event) => updateLayoutSettings({ chatDock: event.target.value === 'right' ? 'right' : 'left', chatPanePosition: 'column' })}><option value="left">Left of main output</option><option value="right">Right of main output</option></select></label> : null}
                          <label><span>Chat font</span><select value={clientSettings.layout.chatFontFamily} onChange={(event) => { if (isSidebarFontFamily(event.target.value)) updateLayoutSettings({ chatFontFamily: event.target.value }) }}>{SIDEBAR_FONT_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
                          <label><span>Chat font size</span><select value={clientSettings.layout.chatFontSize} onChange={(event) => updateLayoutSettings({ chatFontSize: Number(event.target.value) })}>{OUTPUT_FONT_SIZE_OPTIONS.map((size) => <option key={size} value={size}>{size}px</option>)}</select></label>
                          {isStarWarsConnection ? <label>
                            <span>Placement</span>
                            <select
                              value={clientSettings.layout.chatPanePosition}
                              onChange={(event) => {
                                if (isChatPanePosition(event.target.value)) {
                                  updateLayoutSettings({ chatPanePosition: event.target.value })
                                }
                              }}
                            >
                              {CHAT_PANE_POSITION_OPTIONS.map((option) => (
                                <option key={option.value} value={option.value}>
                                  {option.label}
                                </option>
                              ))}
                            </select></label> : null}

                          <label>
                            <span>Width mode</span>
                            <select
                              value={clientSettings.layout.chatPaneWidthUnit}
                              onChange={(event) => {
                                if (isSidebarWidthUnit(event.target.value)) {
                                  updateChatPaneWidthUnit(event.target.value)
                                }
                              }}
                            >
                              {SIDEBAR_WIDTH_UNIT_OPTIONS.map((option) => (
                                <option key={option.value} value={option.value}>
                                  {option.label}
                                </option>
                              ))}
                            </select>
                          </label>

                          <label>
                            <span>Width {clientSettings.layout.chatPaneWidthUnit === 'percent' ? '(%)' : '(px)'}</span>
                            <input
                              type="number"
                              min={clientSettings.layout.chatPaneWidthUnit === 'percent' ? 15 : 180}
                              max={clientSettings.layout.chatPaneWidthUnit === 'percent' ? 70 : 1200}
                              step={1}
                              inputMode="numeric"
                              value={
                                clientSettings.layout.chatPaneWidthUnit === 'percent'
                                  ? clientSettings.layout.chatPaneWidthPercent
                                  : clientSettings.layout.chatPaneWidthPixels
                              }
                              onChange={(event) => {
                                const value = Number(event.target.value)
                                if (!Number.isFinite(value)) return
                                if (clientSettings.layout.chatPaneWidthUnit === 'percent') {
                                  updateChatPaneWidthPercent(value)
                                } else {
                                  updateChatPaneWidthPixels(value)
                                }
                              }}
                            />
                          </label>

                          <label>
                            <span>Height mode</span>
                            <select
                              value={clientSettings.layout.chatPaneHeightUnit}
                              onChange={(event) => {
                                if (isSidebarWidthUnit(event.target.value)) {
                                  updateChatPaneHeightUnit(event.target.value)
                                }
                              }}
                            >
                              {SIDEBAR_WIDTH_UNIT_OPTIONS.map((option) => (
                                <option key={option.value} value={option.value}>
                                  {option.label}
                                </option>
                              ))}
                            </select>
                          </label>

                          <label>
                            <span>Height {clientSettings.layout.chatPaneHeightUnit === 'percent' ? '(%)' : '(px)'}</span>
                            <input
                              type="number"
                              min={clientSettings.layout.chatPaneHeightUnit === 'percent' ? 20 : 160}
                              max={clientSettings.layout.chatPaneHeightUnit === 'percent' ? 100 : 1600}
                              step={1}
                              inputMode="numeric"
                              value={
                                clientSettings.layout.chatPaneHeightUnit === 'percent'
                                  ? clientSettings.layout.chatPaneHeightPercent
                                  : clientSettings.layout.chatPaneHeightPixels
                              }
                              onChange={(event) => {
                                const value = Number(event.target.value)
                                if (!Number.isFinite(value)) return
                                if (clientSettings.layout.chatPaneHeightUnit === 'percent') {
                                  updateChatPaneHeightPercent(value)
                                } else {
                                  updateChatPaneHeightPixels(value)
                                }
                              }}
                            />
                          </label>
                        </div>

                        {isStarWarsConnection && clientSettings.layout.chatPanePosition === 'column' ? (
                          <div className="settings-fields">
                            {LAYOUT_COLUMN_OPTIONS.map((column) => (
                              <label key={column.id}>
                                <span>{column.label} position</span>
                                <select
                                  value={LAYOUT_COLUMN_POSITION_OPTIONS[clientSettings.layout.columnOrder.indexOf(column.id)]?.value}
                                  onChange={(event) => {
                                    if (isLayoutColumnPosition(event.target.value)) {
                                      updateLayoutColumnPosition(column.id, event.target.value)
                                    }
                                  }}
                                >
                                  {LAYOUT_COLUMN_POSITION_OPTIONS.map((option) => (
                                    <option key={option.value} value={option.value}>
                                      {option.label}
                                    </option>
                                  ))}
                                </select>
                              </label>
                            ))}
                          </div>
                        ) : null}
                      </section>
                    ) : null}

                    <section className="settings-group">
                      <div className="settings-group-header">
                        <h4>Sidebar width</h4>
                        <p>Choose whether the sidebar width uses a percentage of the layout or a fixed pixel width.</p>
                      </div>

                      <div className="settings-fields">
                        <label>
                          <span>Width mode</span>
                          <select
                            value={clientSettings.layout.sidebarWidthUnit}
                            onChange={(event) => {
                              if (isSidebarWidthUnit(event.target.value)) {
                                updateSidebarWidthUnit(event.target.value)
                              }
                            }}
                          >
                            {SIDEBAR_WIDTH_UNIT_OPTIONS.map((option) => (
                              <option key={option.value} value={option.value}>
                                {option.label}
                              </option>
                            ))}
                          </select>
                        </label>

                        <label>
                          <span>Percent width</span>
                          <input
                            type="number"
                            min={15}
                            max={50}
                            step={1}
                            inputMode="numeric"
                            value={clientSettings.layout.sidebarWidthPercent}
                            onChange={(event) => {
                              const nextValue = parsePositiveIntegerInput(event.target.value)
                              if (nextValue !== null) {
                                updateSidebarWidthPercent(nextValue)
                              }
                            }}
                          />
                        </label>

                        <label>
                          <span>Pixel width</span>
                          <input
                            type="number"
                            min={240}
                            max={960}
                            step={1}
                            inputMode="numeric"
                            value={clientSettings.layout.sidebarWidthPixels}
                            onChange={(event) => {
                              const nextValue = parsePositiveIntegerInput(event.target.value)
                              if (nextValue !== null) {
                                updateSidebarWidthPixels(nextValue)
                              }
                            }}
                          />
                        </label>
                      </div>
                    </section>

                    <section className="settings-group">
                      <div className="settings-group-header">
                        <h4>HUD gauges</h4>
                        <p>Show or hide each gauge, control opponent and tank visibility rules, and size each bar in percent or pixels.</p>
                      </div>

                      <div className="automation-list">
                        {STANDARD_GAUGE_OPTIONS.map((option) => {
                          const gaugeSettings = clientSettings.layout.gauges[option.id]

                          return (
                            <div key={option.id} className="automation-item">
                              <div className="automation-item-header">
                                <strong>{option.label}</strong>

                                <label className="automation-toggle">
                                  <input
                                    type="checkbox"
                                    checked={gaugeSettings.visible}
                                    onChange={(event) => updateGaugeVisibility(option.id, event.target.checked)}
                                  />
                                  <span>{gaugeSettings.visible ? 'Shown' : 'Hidden'}</span>
                                </label>
                              </div>

                              <div className="settings-fields">
                                <label>
                                  <span>Width mode</span>
                                  <select
                                    value={gaugeSettings.widthUnit}
                                    onChange={(event) => {
                                      if (isSidebarWidthUnit(event.target.value)) {
                                        updateGaugeWidthUnit(option.id, event.target.value)
                                      }
                                    }}
                                  >
                                    {SIDEBAR_WIDTH_UNIT_OPTIONS.map((widthOption) => (
                                      <option key={widthOption.value} value={widthOption.value}>
                                        {widthOption.label}
                                      </option>
                                    ))}
                                  </select>
                                </label>

                                <label>
                                  <span>Percent width</span>
                                  <input
                                    type="number"
                                    min={15}
                                    max={100}
                                    step={1}
                                    inputMode="numeric"
                                    value={gaugeSettings.widthPercent}
                                    onChange={(event) => {
                                      const nextValue = parsePositiveIntegerInput(event.target.value)
                                      if (nextValue !== null) {
                                        updateGaugeWidthPercent(option.id, nextValue)
                                      }
                                    }}
                                  />
                                </label>

                                <label>
                                  <span>Pixel width</span>
                                  <input
                                    type="number"
                                    min={120}
                                    max={960}
                                    step={1}
                                    inputMode="numeric"
                                    value={gaugeSettings.widthPixels}
                                    onChange={(event) => {
                                      const nextValue = parsePositiveIntegerInput(event.target.value)
                                      if (nextValue !== null) {
                                        updateGaugeWidthPixels(option.id, nextValue)
                                      }
                                    }}
                                  />
                                </label>
                              </div>
                            </div>
                          )
                        })}

                        {COMBAT_GAUGE_OPTIONS.map((option) => {
                          const gaugeSettings = clientSettings.layout.gauges[option.id]

                          return (
                            <div key={option.id} className="automation-item">
                              <div className="automation-item-header">
                                <div>
                                  <strong>{option.label}</strong>
                                  <p className="automation-menu-help">
                                    Choose whether this bar stays hidden, appears only in combat, or stays visible all the time.
                                  </p>
                                </div>
                              </div>

                              <div className="settings-fields">
                                <label>
                                  <span>Visibility</span>
                                  <select
                                    value={gaugeSettings.visibilityMode}
                                    onChange={(event) => {
                                      if (isGaugeVisibilityMode(event.target.value)) {
                                        updateCombatGaugeVisibilityMode(option.id, event.target.value)
                                      }
                                    }}
                                  >
                                    {GAUGE_VISIBILITY_MODE_OPTIONS.map((visibilityOption) => (
                                      <option key={visibilityOption.value} value={visibilityOption.value}>
                                        {visibilityOption.label}
                                      </option>
                                    ))}
                                  </select>
                                </label>

                                <label>
                                  <span>Width mode</span>
                                  <select
                                    value={gaugeSettings.widthUnit}
                                    onChange={(event) => {
                                      if (isSidebarWidthUnit(event.target.value)) {
                                        updateGaugeWidthUnit(option.id, event.target.value)
                                      }
                                    }}
                                  >
                                    {SIDEBAR_WIDTH_UNIT_OPTIONS.map((widthOption) => (
                                      <option key={widthOption.value} value={widthOption.value}>
                                        {widthOption.label}
                                      </option>
                                    ))}
                                  </select>
                                </label>

                                <label>
                                  <span>Percent width</span>
                                  <input
                                    type="number"
                                    min={15}
                                    max={100}
                                    step={1}
                                    inputMode="numeric"
                                    value={gaugeSettings.widthPercent}
                                    onChange={(event) => {
                                      const nextValue = parsePositiveIntegerInput(event.target.value)
                                      if (nextValue !== null) {
                                        updateGaugeWidthPercent(option.id, nextValue)
                                      }
                                    }}
                                  />
                                </label>

                                <label>
                                  <span>Pixel width</span>
                                  <input
                                    type="number"
                                    min={120}
                                    max={960}
                                    step={1}
                                    inputMode="numeric"
                                    value={gaugeSettings.widthPixels}
                                    onChange={(event) => {
                                      const nextValue = parsePositiveIntegerInput(event.target.value)
                                      if (nextValue !== null) {
                                        updateGaugeWidthPixels(option.id, nextValue)
                                      }
                                    }}
                                  />
                                </label>
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    </section>

                    <section className="settings-group">
                      <div className="settings-group-header">
                        <h4>Map tabs</h4>
                        <p>Toggle the graphic and ASCII map tabs and their legends on or off.</p>
                      </div>

                      <div className="settings-toggle-list">
                        {LAYOUT_MAP_TOGGLE_OPTIONS.map((option) => (
                          <label key={option.id} className="automation-toggle">
                            <input
                              type="checkbox"
                              checked={clientSettings.layout.mapPanels[option.id]}
                              onChange={(event) => updateLayoutMapPanelVisibility(option.id, event.target.checked)}
                            />
                            <span>{option.label}</span>
                          </label>
                        ))}
                      </div>
                    </section>

                    <section className="settings-group">
                      <div className="settings-group-header">
                        <h4>Sidebar tabs</h4>
                        <p>
                          Show or hide the Player info, Group, Affects, and Quest tabs
                          {isStarWarsConnection ? ', plus the Gear tab' : ''}.
                        </p>
                      </div>

                      <div className="settings-toggle-list">
                        {LAYOUT_SIDEBAR_TOGGLE_OPTIONS.filter((option) => isStarWarsConnection || option.id !== 'gear').map((option) => (
                          <label key={option.id} className="automation-toggle">
                            <input
                              type="checkbox"
                              checked={clientSettings.layout.sidebarTabs[option.id]}
                              onChange={(event) => updateLayoutSidebarTabVisibility(option.id, event.target.checked)}
                            />
                            <span>{option.label}</span>
                          </label>
                        ))}
                      </div>
                    </section>

                    <section className="settings-group">
                      <div className="settings-group-header">
                        <h4>Player info details</h4>
                        <p>Choose which sections remain visible inside the Player info tab.</p>
                      </div>

                      {!clientSettings.layout.sidebarTabs.character ? (
                        <p className="automation-menu-help">Turn the Player info tab back on to show these details.</p>
                      ) : null}

                      <div className="settings-toggle-list">
                        {PLAYER_INFO_SECTION_TOGGLE_OPTIONS.map((option) => (
                          <label key={option.id} className="automation-toggle">
                            <input
                              type="checkbox"
                              checked={clientSettings.layout.playerInfoSections[option.id]}
                              disabled={!clientSettings.layout.sidebarTabs.character}
                              onChange={(event) => updateLayoutPlayerInfoSectionVisibility(option.id, event.target.checked)}
                            />
                            <span>{option.label}</span>
                          </label>
                        ))}
                      </div>
                    </section>
                  </div>
                </div>
              </div>
            ) : null}
          </div>

          <div className="window-menu-item">
            <button
              type="button"
              className={`window-menu-link${openAutomationMenu === 'settings' ? ' window-menu-link-open' : ''}`}
              aria-expanded={openAutomationMenu === 'settings'}
              onClick={() => toggleAutomationMenu('settings')}
            >
              Settings
            </button>

            {openAutomationMenu === 'settings' ? (
              <div className="window-menu-dropdown">
                <div className="automation-menu-content">
                  <div className="automation-section-header">
                    <div>
                      <h3>Settings</h3>
                      <p>Adjust output behavior and save or load your full client configuration.</p>
                    </div>

                    <div className="automation-actions">
                      <button type="button" onClick={() => configFileInputRef.current?.click()}>
                        Load
                      </button>
                      <button type="button" onClick={handleConfigExport}>
                        Save
                      </button>
                    </div>
                  </div>

                  <p className="automation-menu-help">
                    Saved config files include display settings, key bindings, MSDP variable mappings, aliases, and triggers.
                  </p>

                  <div className="settings-list">
                    <section className="settings-group">
                      <div className="settings-group-header">
                        <h4>Connection defaults</h4>
                        <p>Choose the MUD selected on load, or save a named custom host and port.</p>
                      </div>

                      <div className="settings-fields">
                        <label>
                          <span>Default MUD</span>
                          <select
                            value={clientSettings.connection.defaultMudId}
                            onChange={(event) => updateConnectionSettings({ defaultMudId: event.target.value })}
                          >
                            {uiSettings.connection.muds.map((mud) => (
                              <option key={mud.id} value={mud.id}>
                                {mud.name}
                              </option>
                            ))}
                            <option value={CUSTOM_MUD_VALUE}>{getCustomMudOptionLabel(clientSettings)}</option>
                          </select>
                        </label>
                      </div>

                      {clientSettings.connection.defaultMudId === CUSTOM_MUD_VALUE ? (
                        <div className="settings-fields">
                          <label>
                            <span>Custom MUD name</span>
                            <input
                              value={clientSettings.connection.customMudName}
                              onChange={(event) => updateConnectionSettings({ customMudName: event.target.value })}
                              placeholder="My MUD"
                            />
                          </label>

                          <label>
                            <span>Custom host</span>
                            <input
                              value={clientSettings.connection.customHost}
                              onChange={(event) => updateConnectionSettings({ customHost: event.target.value })}
                              placeholder={DEFAULT_HOST}
                            />
                          </label>

                          <label>
                            <span>Custom port</span>
                            <input
                              type="number"
                              min={1}
                              max={65535}
                              step={1}
                              inputMode="numeric"
                              value={clientSettings.connection.customPort}
                              onChange={(event) => {
                                const nextValue = parsePositiveIntegerInput(event.target.value)
                                if (nextValue !== null) {
                                  updateConnectionSettings({ customPort: nextValue })
                                }
                              }}
                            />
                          </label>
                        </div>
                      ) : null}

                      <div className="settings-toggle-list">
                        <label className="automation-toggle">
                          <input
                            type="checkbox"
                            checked={clientSettings.connection.autoLoginEnabled}
                            onChange={(event) => updateConnectionSettings({ autoLoginEnabled: event.target.checked })}
                          />
                          <span>Offer saved-character auto-login when connecting</span>
                        </label>
                      </div>

                      <p className="automation-menu-help">
                        Saved credentials stay only in this browser&apos;s local storage and are never included in exported settings.
                        LuminariMUD always uses manual login for now.
                      </p>
                    </section>

                    <section className="settings-group">
                      <div className="settings-group-header">
                        <h4>Output window</h4>
                        <p>Fine-tune readability and scrolling in the main MUD output pane.</p>
                      </div>

                      <div className="settings-fields">
                        <label>
                          <span>Font size</span>
                          <select
                            value={String(clientSettings.terminal.fontSize)}
                            onChange={(event) =>
                              updateTerminalSettings({ fontSize: Number.parseInt(event.target.value, 10) })
                            }
                          >
                            {OUTPUT_FONT_SIZE_OPTIONS.map((fontSize) => (
                              <option key={fontSize} value={fontSize}>
                                {fontSize}px
                              </option>
                            ))}
                          </select>
                        </label>

                        <label>
                          <span>History lines</span>
                          <input
                            type="number"
                            min={1}
                            max={MAX_TERMINAL_HISTORY_LINES}
                            step={1}
                            inputMode="numeric"
                            value={clientSettings.terminal.maxHistoryLines}
                            onChange={(event) => {
                              const nextValue = parsePositiveIntegerInput(event.target.value)
                              if (nextValue !== null) {
                                updateTerminalSettings({ maxHistoryLines: clampTerminalHistoryLines(nextValue) })
                              }
                            }}
                          />
                        </label>

                        <label>
                          <span>Line spacing</span>
                          <select
                            value={String(clientSettings.terminal.lineHeight)}
                            onChange={(event) =>
                              updateTerminalSettings({ lineHeight: Number.parseFloat(event.target.value) })
                            }
                          >
                            {OUTPUT_LINE_HEIGHT_OPTIONS.map((option) => (
                              <option key={option.value} value={option.value}>
                                {option.label}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>

                      <div className="settings-toggle-list">
                        <label className="automation-toggle">
                          <input
                            type="checkbox"
                            checked={clientSettings.terminal.autoScroll}
                            onChange={(event) => updateTerminalSettings({ autoScroll: event.target.checked })}
                          />
                          <span>Follow new output when at bottom</span>
                        </label>

                        <label className="automation-toggle">
                          <input
                            type="checkbox"
                            checked={clientSettings.terminal.wrapLines}
                            onChange={(event) => updateTerminalSettings({ wrapLines: event.target.checked })}
                          />
                          <span>Wrap long lines in the output window</span>
                        </label>
                      </div>
                    </section>

                    <section className="settings-group">
                      <div className="settings-group-header">
                        <h4>Minimap</h4>
                        <p>Control the map text size, pane height, and which map view opens by default.</p>
                      </div>

                      <div className="settings-fields">
                        <label>
                          <span>Default map</span>
                          <select
                            value={clientSettings.minimap.defaultMapType}
                            onChange={(event) => {
                              if (isDefaultMapType(event.target.value)) {
                                updateMinimapSettings({ defaultMapType: event.target.value })
                              }
                            }}
                          >
                            {DEFAULT_MAP_TYPE_OPTIONS.map((option) => (
                              <option key={option.value} value={option.value}>
                                {option.label}
                              </option>
                            ))}
                          </select>
                        </label>

                        <label>
                          <span>Font size</span>
                          <input
                            type="number"
                            min={8}
                            max={48}
                            step={1}
                            inputMode="numeric"
                            value={clientSettings.minimap.fontSize}
                            onChange={(event) => {
                              const nextValue = parsePositiveIntegerInput(event.target.value)
                              if (nextValue !== null) {
                                updateMinimapSettings({ fontSize: nextValue })
                              }
                            }}
                          />
                        </label>

                        <label>
                          <span>Pane height</span>
                          <input
                            type="number"
                            min={6}
                            max={48}
                            step={1}
                            inputMode="numeric"
                            value={clientSettings.minimap.paneHeight}
                            onChange={(event) => {
                              const nextValue = parsePositiveIntegerInput(event.target.value)
                              if (nextValue !== null) {
                                updateMinimapSettings({ paneHeight: nextValue })
                              }
                            }}
                          />
                        </label>
                      </div>
                    </section>

                    <section className="settings-group">
                      <div className="settings-group-header">
                        <h4>Sidebar panels</h4>
                        <p>Use one shared font for character info, quests, group, and affects.</p>
                      </div>

                      <div className="settings-fields">
                        <label>
                          <span>Panel font</span>
                          <select
                            value={clientSettings.sidebar.fontFamily}
                            onChange={(event) => {
                              if (isSidebarFontFamily(event.target.value)) {
                                updateSidebarSettings({ fontFamily: event.target.value })
                              }
                            }}
                          >
                            {SIDEBAR_FONT_OPTIONS.map((option) => (
                              <option key={option.value} value={option.value}>
                                {option.label}
                              </option>
                            ))}
                          </select>
                        </label>

                        <label>
                          <span>Panel font size</span>
                          <input
                            type="number"
                            min={8}
                            max={32}
                            step={1}
                            inputMode="numeric"
                            value={clientSettings.sidebar.fontSize}
                            onChange={(event) => {
                              const nextValue = parsePositiveIntegerInput(event.target.value)
                              if (nextValue !== null) {
                                updateSidebarSettings({ fontSize: nextValue })
                              }
                            }}
                          />
                        </label>
                      </div>
                    </section>
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        </div>

        {automationNotice ? (
          <p className={`window-menu-status window-menu-status-${automationNotice.kind}`}>{automationNotice.text}</p>
        ) : null}

        <input
          ref={configFileInputRef}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={handleConfigImport}
        />
      </div>

      {showHeader ? (
        <div className="app-header" data-prevent-command-focus>
          <header className="topbar">
            {showBranding ? (
              <div className={`game-branding${MUD_LOGOS[selectedMudId] ? ' game-branding-themed' : ''}`}>
                {MUD_LOGOS[selectedMudId] ? (
                  <div className={`game-logo game-logo-${selectedMudId}`}>
                    <img src={MUD_LOGOS[selectedMudId]} alt={selectedMudPreset?.name ?? 'Selected MUD'} />
                    {selectedMudId === 'luminari' ? <span aria-hidden="true">LuminariMUD</span> : null}
                  </div>
                ) : null}
                <p className="eyebrow">{uiSettings.personalization.eyebrow}</p>
                <h1>{uiSettings.personalization.title}</h1>
                <p className="subtitle">{uiSettings.personalization.subtitle}</p>
              </div>
            ) : null}

            <form className="connection-form panel" onSubmit={handleConnectionSubmit}>
              {uiSettings.connection.muds.length > 0 ? (
                <label>
                  <span>MUD</span>
                  <select value={selectedMudId} onChange={(event) => handleMudPresetChange(event.target.value)}>
                    {uiSettings.connection.muds.map((mud) => (
                      <option key={mud.id} value={mud.id}>
                        {mud.name}
                      </option>
                    ))}
                    <option value={CUSTOM_MUD_VALUE}>{getCustomMudOptionLabel(clientSettings)}</option>
                  </select>
                  {selectedMudPreset?.description ? (
                    <small className="connection-form-help">{selectedMudPreset.description}</small>
                  ) : null}
                </label>
              ) : null}

              <label>
                <span>Host</span>
                <input value={host} onChange={(event) => handleHostChange(event.target.value)} />
              </label>

              <label>
                <span>Port</span>
                <input
                  inputMode="numeric"
                  value={port}
                  onChange={(event) => handlePortChange(Number(event.target.value) || DEFAULT_PORT)}
                />
              </label>

              <button type="submit" disabled={!canConnect}>
                {connected ? 'Disconnect' : status === 'connecting' ? 'Connecting…' : 'Connect'}
              </button>
            </form>
          </header>

          <section className="status-row">
            <div className={`status-pill status-${status}`}>{status}</div>
            <p>{statusDetail}</p>
          </section>
        </div>
      ) : null}

      {isAutoLoginDialogOpen ? (
        <div className="auto-login-modal-backdrop" role="presentation">
          <section className="panel auto-login-modal" role="dialog" aria-modal="true" aria-labelledby="auto-login-title">
            <div className="auto-login-modal-header">
              <div>
                <h2 id="auto-login-title">Saved characters</h2>
                <p>Choose a character for {selectedMudPreset?.name ?? 'this MUD'}, or continue with manual login.</p>
              </div>
              <button type="button" aria-label="Close saved characters" onClick={() => setIsAutoLoginDialogOpen(false)}>
                ×
              </button>
            </div>

            {isCreateAccountFormOpen ? (
              <form className="auto-login-editor" onSubmit={(event) => { event.preventDefault(); connectForCharacterCreation() }}>
                <h3>Create a new Krynn character</h3>
                <p>Sign in to an existing account. Its unlocked races and classes will be available during creation.</p>
                <label><span>Account name</span><input required autoComplete="username" value={creationAccount} onChange={(event) => setCreationAccount(event.target.value)} /></label>
                <label><span>Account password</span><input required type="password" autoComplete="current-password" value={creationPassword} onChange={(event) => setCreationPassword(event.target.value)} /></label>
                <label className="automation-toggle"><input type="checkbox" checked={saveCreationLogin} onChange={(event) => setSaveCreationLogin(event.target.checked)} /><span>Save this character’s login on this device</span></label>
                <div className="auto-login-actions"><button type="button" onClick={() => { setIsCreateAccountFormOpen(false); setCreationPassword('') }}>Cancel</button><button type="submit">Choose character name</button></div>
              </form>
            ) : isAutoLoginEditorOpen && editingAutoLoginProfile ? (
              <form
                className="auto-login-editor"
                onSubmit={(event) => {
                  event.preventDefault()
                  saveAutoLoginProfile()
                }}
              >
                <label>
                  <span>MUD</span>
                  <select
                    value={editingAutoLoginProfile.mudId}
                    onChange={(event) => {
                      const mudId = event.target.value
                      if (isAutoLoginMudId(mudId)) {
                        setEditingAutoLoginProfile((current) => current ? { ...current, mudId } : current)
                      }
                    }}
                  >
                    <option value="krynn">Chronicles of Krynn</option>
                    <option value="faerun">Faerun</option>
                    <option value="starwars">d20MUD: Star Wars</option>
                  </select>
                </label>
                <label>
                  <span>Account name</span>
                  <input
                    autoComplete="username"
                    value={editingAutoLoginProfile.accountName}
                    onChange={(event) => setEditingAutoLoginProfile((current) => current ? { ...current, accountName: event.target.value } : current)}
                  />
                </label>
                <label>
                  <span>Account password</span>
                  <input
                    type="password"
                    autoComplete="current-password"
                    value={editingAutoLoginProfile.accountPassword}
                    onChange={(event) => setEditingAutoLoginProfile((current) => current ? { ...current, accountPassword: event.target.value } : current)}
                  />
                </label>
                <label>
                  <span>Character name</span>
                  <input
                    value={editingAutoLoginProfile.characterName}
                    onChange={(event) => setEditingAutoLoginProfile((current) => current ? { ...current, characterName: event.target.value } : current)}
                  />
                </label>
                <label className="automation-toggle">
                  <input
                    type="checkbox"
                    checked={editingAutoLoginProfile.autoLogin}
                    onChange={(event) => setEditingAutoLoginProfile((current) => current ? { ...current, autoLogin: event.target.checked } : current)}
                  />
                  <span>Automatically send credentials and select this character</span>
                </label>
                <div className="auto-login-actions">
                  <button type="button" onClick={() => { setIsAutoLoginEditorOpen(false); setEditingAutoLoginProfile(null) }}>
                    Cancel
                  </button>
                  <button type="submit">Save character</button>
                </div>
              </form>
            ) : (
              <>
                <div className="auto-login-profile-list">
                  {selectedMudAutoLoginProfiles.length === 0 ? (
                    <p className="automation-menu-help">No saved characters for this MUD yet.</p>
                  ) : (
                    selectedMudAutoLoginProfiles.map((profile) => (
                      <div className="auto-login-profile" key={profile.id}>
                        <button type="button" className="auto-login-profile-select" onClick={() => startMudConnection(profile)}>
                          <strong>{profile.characterName}</strong>
                          <span>{profile.accountName} · {profile.autoLogin ? 'Auto-login enabled' : 'Manual after connect'}</span>
                        </button>
                        <button type="button" aria-label={`Edit ${profile.characterName}`} onClick={() => beginAutoLoginProfileEdit(profile)}>Edit</button>
                        <button type="button" aria-label={`Remove saved login for ${profile.characterName}`} title="Remove this saved login from your browser" onClick={() => deleteAutoLoginProfile(profile.id)}>Remove login</button>
                      </div>
                    ))
                  )}
                </div>
                <div className="auto-login-actions">
                  {ENABLE_UI_CHARACTER_CREATION && selectedMudId === 'krynn' ? <button type="button" onClick={beginCharacterCreation}>Create new character</button> : null}
                  <button type="button" onClick={() => beginAutoLoginProfileEdit()}>Add saved login</button>
                  <button type="button" onClick={() => startMudConnection()}>Log in manually</button>
                </div>
              </>
            )}
          </section>
        </div>
      ) : null}

      {selectedMudId === 'krynn' && isCreationOpen ? <WebOutputModal title="Create your Krynn character" titleId="character-creation-title" closeLabel="Minimize character creation" hideCloseButton
        className={`character-creation-modal${creationStep?.step === 'race' || creationStep?.step === 'class' ? ' character-creation-modal-grid' : ''}`} onClose={() => { setIsCreationOpen(false); creationOpenRef.current = false }}>
        {creationStep ? <CharacterCreationPanel key={creationStep.id} creation={creationStep} onRespond={sendInputLine} onEdit={(action, text) => sendMessage({ type: 'creation-editor', action, text })} renderText={renderWebTextBlocks} renderInfo={renderCreationInfo} />
          : <div className="creation-waiting"><p role="status">{status === 'error' ? statusDetail : 'Signing in to your account…'}</p><p>The name step will appear once the account is authenticated.</p>
            <button type="button" onClick={() => { creationConnectPendingRef.current = false; sendMessage({ type: 'disconnect' }); setIsCreationOpen(false); creationOpenRef.current = false; setIsAutoLoginDialogOpen(true) }}>Back to saved characters</button></div>}
      </WebOutputModal> : null}

      {selectedMudId === 'krynn' && questNotifications[0] ? (
        questNotifications[0].kind === 'accepted'
          ? <QuestAcceptanceModal key={`accepted:${questNotifications[0].quest.id}`} acceptance={questNotifications[0].quest}
              onClose={() => setQuestNotifications((current) => current.slice(1))} />
          : <QuestCompletionModal key={`complete:${questNotifications[0].quest.id}`} completion={questNotifications[0].quest}
              onClose={() => setQuestNotifications((current) => current.slice(1))} />
      ) : null}

      {infoModals[0] ? <HelpInfoModal key={infoModals[0].info.id} kind={infoModals[0].kind} help={infoModals[0].info} onLore={(target) => sendInputLine(`lore ${target}`)} onClose={() => setInfoModals((current) => current.slice(1))} /> : null}

      {clientSettings.windows.lore && loreModals[0] ? (
        <HelpInfoModal key={loreModals[0].id} kind="Lore" help={loreModals[0]} onClose={() => setLoreModals((current) => current.slice(1))} />
      ) : null}

      {selectedMudPreset?.features?.helpModal && clientSettings.windows.help && helpModal ? (
        <HelpInfoModal help={helpModal} onClose={() => setHelpModal(null)} onNavigate={(topic) => sendInputLine(`help ${topic}`)} />
      ) : null}

      <main
        className={`layout${isMinimalistMode ? ' layout-minimalist' : ''}${isChatPaneColumn ? ' layout-chat-pane-column' : ''}`}
        style={layoutStyle}
      >
        <section className={`terminal-column panel${isChatPaneColumn ? ' layout-column-main' : ''}`}>
          {selectedMudId === 'krynn' ? <RoomQuestNotice value={mudState.roomQuests} currentRoom={mudState.roomVnum} connected={connected} onJoin={sendInputLine} modalEnabled={clientSettings.windows.availableQuests} onOutput={appendWindowOutput} /> : null}
          <div className="terminal-output-shell">
            <div
              ref={terminalRef}
              className="terminal-output"
              data-prevent-command-focus
              onClick={handleTerminalClick}
              style={terminalOutputStyle}
            >
              <div ref={terminalContentRef} className="terminal-output-content" dangerouslySetInnerHTML={{ __html: terminalOutputHtml }} />
            </div>

            {hasUnreadTerminalOutput ? (
              <button
                type="button"
                className="terminal-new-output-button"
                data-prevent-command-focus
                aria-label="New output available. Jump to latest output."
                onClick={handleUnreadTerminalOutputClick}
              >
                New output
              </button>
            ) : null}
          </div>

          {isMinimalistMode || bars.length === 0 ? null : (
            <>
              {isStarWarsConnection ? <StarWarsResourceInfo mudState={mudState} /> : null}
              {selectedMudId === 'krynn' && connected ? <KrynnAmmoStatus value={mudState.ammoStatus} /> : null}
              <div className="bars">
                {bars.map((bar) => (
                  <StatusBar key={bar.id} bar={bar} />
                ))}
              </div>
            </>
          )}

          <form className="command-form" onSubmit={handleCommandSubmit}>
            <input
              ref={commandInputRef}
              value={command}
              onChange={(event) => {
                setCommand(event.target.value)
                setHistoryIndex(null)
                setHistoryDraft(event.target.value)
              }}
              onKeyDown={handleCommandKeyDown}
              placeholder={connected ? 'Type a command…' : 'Connect before sending commands.'}
              readOnly={!connected}
            />
            <button type="submit" disabled={!connected}>
              Send
            </button>
          </form>
        </section>

        {isChatPaneColumn ? chatPane : null}

        {isMinimalistMode || (!showMapPanel && !showSidebarPanel && !isChatPaneBelowSidebar) ? null : (
          <aside className={`sidebar${isChatPaneColumn ? ' layout-column-sidebar' : ''}`}>
            {showMapPanel ? (
              <section className="panel map-panel">
                <div className="panel-header">
                  <div>
                    <h2>Map</h2>
                  </div>
                </div>

                <div className="map-tab-strip" role="tablist" aria-label="Map views">
                  {visibleMapTabs.map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={resolvedActiveMapTab === tab.id}
                      className={`map-tab-button${resolvedActiveMapTab === tab.id ? ' map-tab-button-active' : ''}`}
                      onClick={() => setActiveMapTab(tab.id)}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <div className="map-tab-panel" role="tabpanel" aria-label={activeMapPanel.panelLabel}>
                  {resolvedActiveMapTab === 'graphic' ? (
                    graphicMap ? (
                      <div className="minimap minimap-graphic" style={minimapStyle}>
                        <div
                          className="graphic-map"
                          style={{
                            gridTemplateColumns: `repeat(${graphicMap.width}, minmax(0, 1fr))`,
                            gridTemplateRows: `repeat(${graphicMap.height}, minmax(0, 1fr))`,
                            aspectRatio: `${graphicMap.width} / ${graphicMap.height}`,
                            width: '100%',
                            maxWidth: `${clientSettings.minimap.paneHeight}rem`,
                            maxHeight: `${clientSettings.minimap.paneHeight}rem`,
                          }}
                        >
                          {graphicMap.cells.map((cell) => (
                            <div
                              key={cell.key}
                              className={[
                                'graphic-map-cell',
                                cell.kind === 'room'
                                  ? `graphic-map-tile${cell.isCurrent ? ' graphic-map-tile-current' : ''}`
                                  : cell.kind === 'connector'
                                    ? `graphic-map-connector graphic-map-connector-${cell.orientation}`
                                    : 'graphic-map-empty',
                              ].join(' ')}
                              style={cell.color ? { color: cell.color, background: cell.kind === 'room' ? cell.color : undefined } : undefined}
                              title={cell.title}
                            >
                              {cell.kind === 'room' && cell.markers.length > 0 ? (
                                <div className="graphic-map-markers" aria-hidden="true">
                                  {cell.markers.map((marker) => (
                                    <span
                                      key={marker.id}
                                      className={marker.className ? `graphic-map-marker ${marker.className}` : 'graphic-map-marker'}
                                      title={marker.label}
                                    >
                                      {marker.icon}
                                    </span>
                                  ))}
                                </div>
                              ) : null}
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <div className="minimap" style={minimapStyle}>
                        Waiting for GRAPHIC_MAP MSDP data.
                      </div>
                    )
                  ) : resolvedActiveMapTab === 'graphicLegend' ? (
                    <div className="map-legend-pane" style={minimapStyle}>
                      <section className="map-legend-section">
                        <p className="map-legend-note">
                          Sector names cross-reference Krynn&apos;s ASCII map tables; swatches match this client&apos;s graphic-map colors.
                        </p>
                        <div className="map-legend-grid">
                          {GRAPHIC_MAP_LEGEND_ITEMS.map((item) => (
                            <div key={item.id} className="map-legend-item">
                              <span
                                className="map-legend-swatch"
                                style={{ background: getGraphicMapSectorColor(item.sector ?? 0, false) }}
                                aria-hidden="true"
                              />
                              <div className="map-legend-copy">
                                <strong>{item.label}</strong>
                                <span>{item.detail}</span>
                                {item.sample ? (
                                  <span
                                    className="map-legend-sample"
                                    dangerouslySetInnerHTML={{ __html: renderMudHtml(item.sample) }}
                                  />
                                ) : null}
                              </div>
                            </div>
                          ))}
                        </div>
                      </section>

                      <section className="map-legend-section">
                        <h3>Special exits</h3>
                        <p className="map-legend-note">
                          `GRAPHIC_MAP.sp` markers from Krynn&apos;s `build_graphic_map_specials()` output.
                        </p>
                        <div className="map-legend-grid map-legend-grid-compact">
                          {GRAPHIC_MAP_SPECIAL_LEGEND_ITEMS.map((item) => (
                            <div key={item.id} className="map-legend-item">
                              <span className="map-legend-symbol map-legend-symbol-large" aria-hidden="true">
                                {item.sample}
                              </span>
                              <div className="map-legend-copy">
                                <strong>{item.label}</strong>
                                <span>{item.detail}</span>
                              </div>
                            </div>
                          ))}
                        </div>
                      </section>
                    </div>
                  ) : resolvedActiveMapTab === 'ascii' ? (
                    <pre className="minimap map-ascii-pane" style={minimapStyle} dangerouslySetInnerHTML={{ __html: renderMudHtml(asciiMapOutput) }} />
                  ) : (
                    <div className="map-legend-pane" style={minimapStyle}>
                      <section className="map-legend-section">
                        <p className="map-legend-note">
                          Character samples cross-reference Krynn&apos;s `compact_door_info[]` and compact `map_info[]` entries in `asciimap.c`.
                        </p>
                        <div className="map-legend-grid map-legend-grid-ascii">
                          {ASCII_MAP_LEGEND_ITEMS.map((item) => (
                            <div key={item.id} className="map-legend-item">
                              <span
                                className="map-legend-symbol"
                                dangerouslySetInnerHTML={{ __html: renderMudHtml(item.sample ?? '') }}
                              />
                              <div className="map-legend-copy">
                                <strong>{item.label}</strong>
                                <span>{item.detail}</span>
                              </div>
                            </div>
                          ))}
                        </div>
                      </section>
                    </div>
                  )}
                </div>
              </section>
            ) : null}

            {showSidebarPanel ? (
              <section className="panel tabbed-panel">
                <div className="tab-strip" role="tablist" aria-label="Sidebar sections">
                  {visibleSidebarTabs.map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={resolvedActiveSidebarTab === tab.id}
                      className={`tab-button${resolvedActiveSidebarTab === tab.id ? ' tab-button-active' : ''}`}
                      onClick={() => setActiveSidebarTab(tab.id)}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <div className="tab-panel" role="tabpanel" style={sidebarPanelStyle}>
                  {resolvedActiveSidebarTab === 'character' ? (
                    <>
                      {showCharacterHeading || playerInfoSummary ? (
                        <div className="identity-block">
                          {showCharacterHeading ? (
                            <strong
                              dangerouslySetInnerHTML={{
                                __html: renderMudHtml(characterHeading),
                              }}
                            />
                          ) : null}
                          {playerInfoSummary ? (
                            <span
                              dangerouslySetInnerHTML={{
                                __html: renderMudHtml(playerInfoSummary),
                              }}
                            />
                          ) : null}
                        </div>
                      ) : null}

                      {showAbilityScores ? (
                        <div className="ability-grid" aria-label="Ability scores">
                          {abilityScores.map((score) => (
                            <div key={score.label} className="ability-cell">
                              <span className="ability-label">{score.label}</span>
                              <span className="ability-value">{formatAbilityScore(score.value)}</span>
                            </div>
                          ))}
                        </div>
                      ) : null}

                      {showSavingThrows ? (
                        <div className="saving-throw-grid" aria-label="Saving throws">
                          {savingThrows.map((save) => (
                            <div key={save.label} className="saving-throw-cell">
                              <span className="saving-throw-label">{save.label}</span>
                              <span className="saving-throw-value">{formatSignedNumber(save.value)}</span>
                            </div>
                          ))}
                        </div>
                      ) : null}

                      {showPlayerInfoStats ? (
                        <dl className="stats-grid">
                          {showPosition ? <Stat label="Position" value={mudState.position} /> : null}
                          {showAttack ? <Stat label="Attack" value={formatNumber(mudState.attackBonus)} /> : null}
                          {showArmorClass ? <Stat label="Armor Class" value={formatNumber(mudState.armorClass)} /> : null}
                          {showAlignment ? <Stat label="Alignment" value={mudState.alignment} /> : null}
                          {showMoney ? <Stat label="Money" value={formatNumber(mudState.money)} /> : null}
                          {showMoney ? <Stat label="Bank" value={formatNumber(mudState.bank)} /> : null}
                        </dl>
                      ) : null}
                    </>
                  ) : null}

                  {resolvedActiveSidebarTab === 'clan' && selectedMudId === 'krynn' ? <ClanPanel key={mudState.characterName ?? ''} value={mudState.clanProgress} receivedAt={mudState.clanProgressReceivedAt} connected={connected} onAction={sendInputLine} /> : null}

                  {resolvedActiveSidebarTab === 'roomContents' && selectedMudId === 'krynn' ? <RoomContentsPanel value={mudState.roomContents} currentRoom={mudState.roomVnum} connected={connected} onAction={sendInputLine} /> : null}

                  {resolvedActiveSidebarTab === 'gear' ? <GearPanel value={mudState.gear} /> : null}

                  {resolvedActiveSidebarTab === 'quests' ? (
                    mudState.questInfo ? (
                      <QuestInfoPanel key={`${selectedMudId}:${mudState.characterName ?? ''}`} value={mudState.questInfo} detailsEnabled={selectedMudPreset?.features?.questDetails === true} modalEnabled={clientSettings.windows.questDetails} onOutput={appendWindowOutput} historyValue={mudState.questHistory} onRequestHistory={sendInputLine} />
                    ) : (
                      <EmptyTabMessage message="No quest data reported yet." />
                    )
                  ) : null}

                  {resolvedActiveSidebarTab === 'group' ? (
                    mudState.group ? (
                      <GroupPanel value={mudState.group} />
                    ) : (
                      <EmptyTabMessage message="No group data reported yet." />
                    )
                  ) : null}

                  {resolvedActiveSidebarTab === 'affects' ? (
                    <AffectsPanel
                      value={mudState.affects}
                      cooldowns={mudState.cooldowns}
                      starWarsMode={isStarWarsConnection}
                    />
                  ) : null}
                </div>
              </section>
            ) : null}

            {isChatPaneBelowSidebar ? chatPane : null}
          </aside>
        )}
      </main>
    </div>
  )
}

function createEmptyAlias(): AliasDefinition {
  return {
    id: createAutomationId('alias'),
    pattern: '',
    expansion: '',
    enabled: true,
  }
}

function createEmptyTrigger(): TriggerDefinition {
  return {
    id: createAutomationId('trigger'),
    pattern: '',
    action: '',
    enabled: true,
  }
}

function createEmptyKeyBinding(): KeyBindingDefinition {
  return {
    id: createAutomationId('keybind'),
    code: '',
    key: '',
    command: '',
    enabled: true,
  }
}

function getDefaultKeyBindings(): KeyBindingDefinition[] {
  return DEFAULT_KEY_BINDINGS.map((binding) => ({ ...binding }))
}

function formatKeyBindingLabel(binding: KeyBindingDefinition) {
  if (!binding.code) {
    return 'Press a key'
  }

  return KEY_CODE_LABELS[binding.code] ?? formatKeyboardCode(binding.code)
}

function formatKeyboardCode(code: string) {
  if (code.startsWith('Key') && code.length === 4) {
    return code.slice(3)
  }

  if (code.startsWith('Digit') && code.length === 6) {
    return code.slice(5)
  }

  if (code === 'Space') {
    return 'Space'
  }

  if (code.startsWith('Arrow')) {
    return code.replace('Arrow', 'Arrow ')
  }

  return code.replace(/([a-z])([A-Z])/g, '$1 $2')
}

function createAutomationId(prefix: string) {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`
  }

  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

function expandAliasCommands(text: string, aliases: AliasDefinition[], depth = 0): string[] {
  const trimmedText = text.trim()
  if (!trimmedText) {
    return []
  }

  if (depth >= AUTOMATION_RECURSION_LIMIT) {
    return [trimmedText]
  }

  for (const alias of aliases) {
    if (!alias.enabled) {
      continue
    }

    const match = matchAliasPattern(trimmedText, alias.pattern)
    if (!match) {
      continue
    }

    const expandedText = substituteCaptures(alias.expansion, trimmedText, match.captures)
    const splitCommands = splitCommandSequence(expandedText)
    if (splitCommands.length === 0) {
      return []
    }

    return splitCommands.flatMap((command) => expandAliasCommands(command, aliases, depth + 1))
  }

  return [trimmedText]
}

function consumeTriggerText(text: string, buffer: string, triggers: TriggerDefinition[]) {
  const normalizedText = stripMudFormatting(text).replace(/\r\n/g, '\n').replace(/\r/g, '\n')
  const combined = `${buffer}${normalizedText}`
  const segments = combined.split('\n')
  const nextBuffer = segments.pop() ?? ''
  const commands: string[] = []

  for (const segment of segments) {
    const line = segment.trim()
    if (!line) {
      continue
    }

    for (const trigger of triggers) {
      if (!trigger.enabled) {
        continue
      }

      const match = matchTriggerPattern(line, trigger.pattern)
      if (!match) {
        continue
      }

      const actionText = substituteCaptures(trigger.action, line, match.captures)
      commands.push(...splitCommandSequence(actionText))
    }
  }

  return { buffer: nextBuffer, commands }
}

function matchAliasPattern(text: string, pattern: string) {
  const trimmedPattern = pattern.trim()
  if (!trimmedPattern) {
    return null
  }

  if (trimmedPattern.includes('*')) {
    return matchWildcardPattern(text, trimmedPattern)
  }

  const normalizedText = text.toLowerCase()
  const normalizedPattern = trimmedPattern.toLowerCase()
  if (normalizedText === normalizedPattern) {
    return { captures: [''] }
  }

  if (normalizedText.startsWith(`${normalizedPattern} `)) {
    return { captures: [text.slice(trimmedPattern.length).trimStart()] }
  }

  return null
}

function matchTriggerPattern(text: string, pattern: string) {
  const trimmedPattern = pattern.trim()
  if (!trimmedPattern) {
    return null
  }

  if (trimmedPattern.includes('*')) {
    return matchWildcardPattern(text, trimmedPattern)
  }

  return text.toLowerCase().includes(trimmedPattern.toLowerCase()) ? { captures: [] } : null
}

function matchWildcardPattern(text: string, pattern: string) {
  const escapedSegments = pattern.trim().split('*').map(escapeRegExp)
  const matcher = new RegExp(`^${escapedSegments.join('(.*?)')}$`, 'i')
  const match = matcher.exec(text)
  if (!match) {
    return null
  }

  return { captures: match.slice(1).map((capture) => capture.trim()) }
}

function substituteCaptures(template: string, source: string, captures: string[]) {
  return template.replace(/%(\d)/g, (_match, indexText: string) => {
    const index = Number(indexText)
    if (index === 0) {
      return source
    }

    return captures[index - 1] ?? ''
  })
}

function splitCommandSequence(value: string) {
  return value
    .split(/\r?\n|;/)
    .map((entry) => entry.trim())
    .filter(Boolean)
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function stripMudFormatting(value: string) {
  return convertLuminariColorCodes(value).replace(ANSI_ESCAPE_PATTERN, '')
}

function loadAliasesFromCookies() {
  return parsePersistedAliases(readChunkedCookie(ALIASES_COOKIE_NAME))
}

function loadTriggersFromCookies() {
  return parsePersistedTriggers(readChunkedCookie(TRIGGERS_COOKIE_NAME))
}

function loadClientSettingsFromCookies() {
  return parsePersistedClientSettings(readChunkedCookie(CLIENT_SETTINGS_COOKIE_NAME))
}

function loadAutoLoginProfiles(): AutoLoginProfile[] {
  try {
    return normalizeAutoLoginProfiles(window.localStorage.getItem(AUTO_LOGIN_PROFILES_STORAGE_KEY))
  } catch {
    return []
  }
}

function saveAutoLoginProfiles(profiles: AutoLoginProfile[]) {
  try {
    window.localStorage.setItem(AUTO_LOGIN_PROFILES_STORAGE_KEY, JSON.stringify(profiles))
  } catch {
    // Browsers can block storage; the editor remains usable for this session.
  }
}

function saveAliasesToCookies(aliases: AliasDefinition[]) {
  writeChunkedCookie(ALIASES_COOKIE_NAME, JSON.stringify(aliases))
}

function saveTriggersToCookies(triggers: TriggerDefinition[]) {
  writeChunkedCookie(TRIGGERS_COOKIE_NAME, JSON.stringify(triggers))
}

function saveClientSettingsToCookies(settings: ClientSettings) {
  writeChunkedCookie(CLIENT_SETTINGS_COOKIE_NAME, JSON.stringify(settings))
}

function parsePersistedAliases(value: string | null) {
  if (!value) {
    return []
  }

  try {
    return normalizeAliases(JSON.parse(value))
  } catch {
    return []
  }
}

function parsePersistedTriggers(value: string | null) {
  if (!value) {
    return []
  }

  try {
    return normalizeTriggers(JSON.parse(value))
  } catch {
    return []
  }
}

function parsePersistedClientSettings(value: string | null) {
  if (!value) {
    return DEFAULT_CLIENT_SETTINGS
  }

  try {
    return normalizeClientSettings(JSON.parse(value))
  } catch {
    return DEFAULT_CLIENT_SETTINGS
  }
}

function normalizeAutoLoginProfiles(value: string | null): AutoLoginProfile[] {
  if (!value) {
    return []
  }

  try {
    const parsed: unknown = JSON.parse(value)
    if (!Array.isArray(parsed)) {
      return []
    }

    return parsed.flatMap((entry) => {
      if (!isObjectRecord(entry) || !isAutoLoginMudId(entry.mudId)) {
        return []
      }
      const id = typeof entry.id === 'string' ? entry.id.trim() : ''
      const accountName = typeof entry.accountName === 'string' ? entry.accountName.trim() : ''
      const accountPassword = typeof entry.accountPassword === 'string' ? entry.accountPassword : ''
      const characterName = typeof entry.characterName === 'string' ? entry.characterName.trim() : ''
      if (!id || !accountName || !accountPassword || !characterName) {
        return []
      }
      return [{ id, mudId: entry.mudId, accountName, accountPassword, characterName, autoLogin: entry.autoLogin !== false }]
    })
  } catch {
    return []
  }
}

function parseAliasImport(content: string) {
  let parsed: unknown

  try {
    parsed = JSON.parse(content)
  } catch {
    throw new Error('Alias file is not valid JSON.')
  }

  return normalizeAliases(extractImportedEntries(parsed, 'aliases'), 'Alias file must contain an aliases array.')
}

function parseTriggerImport(content: string) {
  let parsed: unknown

  try {
    parsed = JSON.parse(content)
  } catch {
    throw new Error('Trigger file is not valid JSON.')
  }

  return normalizeTriggers(extractImportedEntries(parsed, 'triggers'), 'Trigger file must contain a triggers array.')
}

function parseClientConfigImport(
  content: string,
  currentSettings: ClientSettings,
  currentAliases: AliasDefinition[],
  currentTriggers: TriggerDefinition[],
) {
  let parsed: unknown

  try {
    parsed = JSON.parse(content)
  } catch {
    throw new Error('Configuration file is not valid JSON.')
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Configuration file must be a JSON object.')
  }

  const record = parsed as Record<string, unknown>
  const type = record.type

  if ('settings' in record) {
    return {
      settings: normalizeClientSettings(record.settings, 'Configuration file must contain a settings object.'),
      aliases: normalizeAliases(extractImportedEntries(record, 'aliases'), 'Configuration file must contain an aliases array.'),
      triggers: normalizeTriggers(
        extractImportedEntries(record, 'triggers'),
        'Configuration file must contain a triggers array.',
      ),
    }
  }

  if (type === 'luminari-web-client-aliases' || ('aliases' in record && !('triggers' in record))) {
    return {
      settings: currentSettings,
      aliases: parseAliasImport(content),
      triggers: currentTriggers,
    }
  }

  if (type === 'luminari-web-client-triggers' || ('triggers' in record && !('aliases' in record))) {
    return {
      settings: currentSettings,
      aliases: currentAliases,
      triggers: parseTriggerImport(content),
    }
  }

  throw new Error('Configuration file must include settings, aliases, and triggers.')
}

function extractImportedEntries(parsed: unknown, key: 'aliases' | 'triggers') {
  if (Array.isArray(parsed)) {
    return parsed
  }

  if (parsed && typeof parsed === 'object' && key in parsed) {
    const nestedEntries = (parsed as Record<string, unknown>)[key]
    if (Array.isArray(nestedEntries)) {
      return nestedEntries
    }
  }

  throw new Error(key === 'aliases' ? 'Alias file must contain an aliases array.' : 'Trigger file must contain a triggers array.')
}

function normalizeClientSettings(value: unknown, emptyStateMessage?: string): ClientSettings {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    if (emptyStateMessage) {
      throw new Error(emptyStateMessage)
    }

    return DEFAULT_CLIENT_SETTINGS
  }

  const record = value as Record<string, unknown>
  const connectionRecord = isObjectRecord(record.connection) ? record.connection : null
  const terminalValue = record.terminal
  if (!terminalValue || typeof terminalValue !== 'object' || Array.isArray(terminalValue)) {
    if (emptyStateMessage) {
      throw new Error('Configuration settings must include a terminal object.')
    }

    return DEFAULT_CLIENT_SETTINGS
  }

  const terminalRecord = terminalValue as Record<string, unknown>
  const layoutRecord = isObjectRecord(record.layout) ? record.layout : null
  const layoutGaugesRecord = isObjectRecord(layoutRecord?.gauges) ? layoutRecord.gauges : null
  const layoutMapPanelsRecord = isObjectRecord(layoutRecord?.mapPanels) ? layoutRecord.mapPanels : null
  const layoutSidebarTabsRecord = isObjectRecord(layoutRecord?.sidebarTabs) ? layoutRecord.sidebarTabs : null
  const layoutPlayerInfoSectionsRecord = isObjectRecord(layoutRecord?.playerInfoSections) ? layoutRecord.playerInfoSections : null
  const minimapRecord = isObjectRecord(record.minimap) ? record.minimap : null
  const sidebarRecord = isObjectRecord(record.sidebar) ? record.sidebar : null

  return {
    windows: normalizeWindowPreferences(record.windows),
    connection: {
      defaultMudId: normalizeDefaultMudId(readOptionalString(connectionRecord ?? {}, ['defaultMudId'])),
      customMudName: readOptionalString(connectionRecord ?? {}, ['customMudName'])?.trim() ?? '',
      customHost: normalizeMudHost(readOptionalString(connectionRecord ?? {}, ['customHost'])),
      customPort: normalizeMudPort(readNumericSetting(connectionRecord?.customPort)),
      autoLoginEnabled:
        typeof connectionRecord?.autoLoginEnabled === 'boolean'
          ? connectionRecord.autoLoginEnabled
          : DEFAULT_CLIENT_SETTINGS.connection.autoLoginEnabled,
    },
    layout: {
      minimalistMode:
        typeof layoutRecord?.minimalistMode === 'boolean'
          ? layoutRecord.minimalistMode
          : DEFAULT_CLIENT_SETTINGS.layout.minimalistMode,
      sidebarWidthUnit: isSidebarWidthUnit(layoutRecord?.sidebarWidthUnit)
        ? layoutRecord.sidebarWidthUnit
        : DEFAULT_CLIENT_SETTINGS.layout.sidebarWidthUnit,
      sidebarWidthPercent: clampSidebarWidthPercent(
        readNumericSetting(layoutRecord?.sidebarWidthPercent),
        DEFAULT_CLIENT_SETTINGS.layout.sidebarWidthPercent,
      ),
      sidebarWidthPixels: clampSidebarWidthPixels(
        readNumericSetting(layoutRecord?.sidebarWidthPixels),
        DEFAULT_CLIENT_SETTINGS.layout.sidebarWidthPixels,
      ),
      chatDock: layoutRecord?.chatDock === 'right' ? 'right' : 'left',
      chatFontFamily: isSidebarFontFamily(layoutRecord?.chatFontFamily) ? layoutRecord.chatFontFamily : 'mono',
      chatFontSize: Math.min(24, Math.max(8, readNumericSetting(layoutRecord?.chatFontSize) ?? 14)),
      chatPanePosition: normalizeChatPanePosition(layoutRecord?.chatPanePosition),
      chatPaneWidthUnit: isSidebarWidthUnit(layoutRecord?.chatPaneWidthUnit)
        ? layoutRecord.chatPaneWidthUnit
        : DEFAULT_CLIENT_SETTINGS.layout.chatPaneWidthUnit,
      chatPaneWidthPercent: clampChatPaneWidthPercent(
        readNumericSetting(layoutRecord?.chatPaneWidthPercent),
        DEFAULT_CLIENT_SETTINGS.layout.chatPaneWidthPercent,
      ),
      chatPaneWidthPixels: clampChatPaneWidthPixels(
        readNumericSetting(layoutRecord?.chatPaneWidthPixels),
        DEFAULT_CLIENT_SETTINGS.layout.chatPaneWidthPixels,
      ),
      chatPaneHeightUnit: isSidebarWidthUnit(layoutRecord?.chatPaneHeightUnit)
        ? layoutRecord.chatPaneHeightUnit
        : DEFAULT_CLIENT_SETTINGS.layout.chatPaneHeightUnit,
      chatPaneHeightPercent: clampChatPaneHeightPercent(
        readNumericSetting(layoutRecord?.chatPaneHeightPercent),
        DEFAULT_CLIENT_SETTINGS.layout.chatPaneHeightPercent,
      ),
      chatPaneHeightPixels: clampChatPaneHeightPixels(
        readNumericSetting(layoutRecord?.chatPaneHeightPixels),
        DEFAULT_CLIENT_SETTINGS.layout.chatPaneHeightPixels,
      ),
      columnOrder: normalizeLayoutColumnOrder(layoutRecord?.columnOrder),
      gauges: {
        health: normalizeStandardGaugeSettings(layoutGaugesRecord?.health, DEFAULT_CLIENT_SETTINGS.layout.gauges.health),
        psp: normalizeStandardGaugeSettings(layoutGaugesRecord?.psp, DEFAULT_CLIENT_SETTINGS.layout.gauges.psp),
        movement: normalizeStandardGaugeSettings(layoutGaugesRecord?.movement, DEFAULT_CLIENT_SETTINGS.layout.gauges.movement),
        experience: normalizeStandardGaugeSettings(layoutGaugesRecord?.experience, DEFAULT_CLIENT_SETTINGS.layout.gauges.experience),
        opponent: normalizeCombatGaugeSettings(layoutGaugesRecord?.opponent, DEFAULT_CLIENT_SETTINGS.layout.gauges.opponent),
        tank: normalizeCombatGaugeSettings(layoutGaugesRecord?.tank, DEFAULT_CLIENT_SETTINGS.layout.gauges.tank),
      },
      mapPanels: {
        graphic:
          typeof layoutMapPanelsRecord?.graphic === 'boolean'
            ? layoutMapPanelsRecord.graphic
            : DEFAULT_CLIENT_SETTINGS.layout.mapPanels.graphic,
        graphicLegend:
          typeof layoutMapPanelsRecord?.graphicLegend === 'boolean'
            ? layoutMapPanelsRecord.graphicLegend
            : DEFAULT_CLIENT_SETTINGS.layout.mapPanels.graphicLegend,
        ascii:
          typeof layoutMapPanelsRecord?.ascii === 'boolean'
            ? layoutMapPanelsRecord.ascii
            : DEFAULT_CLIENT_SETTINGS.layout.mapPanels.ascii,
        asciiLegend:
          typeof layoutMapPanelsRecord?.asciiLegend === 'boolean'
            ? layoutMapPanelsRecord.asciiLegend
            : DEFAULT_CLIENT_SETTINGS.layout.mapPanels.asciiLegend,
      },
      sidebarTabs: {
        clan: typeof layoutSidebarTabsRecord?.clan === 'boolean' ? layoutSidebarTabsRecord.clan : true,
        roomContents: typeof layoutSidebarTabsRecord?.roomContents === 'boolean' ? layoutSidebarTabsRecord.roomContents : true,
        character:
          typeof layoutSidebarTabsRecord?.character === 'boolean'
            ? layoutSidebarTabsRecord.character
            : DEFAULT_CLIENT_SETTINGS.layout.sidebarTabs.character,
        gear:
          typeof layoutSidebarTabsRecord?.gear === 'boolean'
            ? layoutSidebarTabsRecord.gear
            : DEFAULT_CLIENT_SETTINGS.layout.sidebarTabs.gear,
        quests:
          typeof layoutSidebarTabsRecord?.quests === 'boolean'
            ? layoutSidebarTabsRecord.quests
            : DEFAULT_CLIENT_SETTINGS.layout.sidebarTabs.quests,
        group:
          typeof layoutSidebarTabsRecord?.group === 'boolean'
            ? layoutSidebarTabsRecord.group
            : DEFAULT_CLIENT_SETTINGS.layout.sidebarTabs.group,
        affects:
          typeof layoutSidebarTabsRecord?.affects === 'boolean'
            ? layoutSidebarTabsRecord.affects
            : DEFAULT_CLIENT_SETTINGS.layout.sidebarTabs.affects,
      },
      playerInfoSections: {
        characterName:
          typeof layoutPlayerInfoSectionsRecord?.characterName === 'boolean'
            ? layoutPlayerInfoSectionsRecord.characterName
            : DEFAULT_CLIENT_SETTINGS.layout.playerInfoSections.characterName,
        race:
          typeof layoutPlayerInfoSectionsRecord?.race === 'boolean'
            ? layoutPlayerInfoSectionsRecord.race
            : DEFAULT_CLIENT_SETTINGS.layout.playerInfoSections.race,
        className:
          typeof layoutPlayerInfoSectionsRecord?.className === 'boolean'
            ? layoutPlayerInfoSectionsRecord.className
            : DEFAULT_CLIENT_SETTINGS.layout.playerInfoSections.className,
        abilityScores:
          typeof layoutPlayerInfoSectionsRecord?.abilityScores === 'boolean'
            ? layoutPlayerInfoSectionsRecord.abilityScores
            : DEFAULT_CLIENT_SETTINGS.layout.playerInfoSections.abilityScores,
        savingThrows:
          typeof layoutPlayerInfoSectionsRecord?.savingThrows === 'boolean'
            ? layoutPlayerInfoSectionsRecord.savingThrows
            : DEFAULT_CLIENT_SETTINGS.layout.playerInfoSections.savingThrows,
        position:
          typeof layoutPlayerInfoSectionsRecord?.position === 'boolean'
            ? layoutPlayerInfoSectionsRecord.position
            : DEFAULT_CLIENT_SETTINGS.layout.playerInfoSections.position,
        attack:
          typeof layoutPlayerInfoSectionsRecord?.attack === 'boolean'
            ? layoutPlayerInfoSectionsRecord.attack
            : DEFAULT_CLIENT_SETTINGS.layout.playerInfoSections.attack,
        armorClass:
          typeof layoutPlayerInfoSectionsRecord?.armorClass === 'boolean'
            ? layoutPlayerInfoSectionsRecord.armorClass
            : DEFAULT_CLIENT_SETTINGS.layout.playerInfoSections.armorClass,
        alignment:
          typeof layoutPlayerInfoSectionsRecord?.alignment === 'boolean'
            ? layoutPlayerInfoSectionsRecord.alignment
            : DEFAULT_CLIENT_SETTINGS.layout.playerInfoSections.alignment,
        money:
          typeof layoutPlayerInfoSectionsRecord?.money === 'boolean'
            ? layoutPlayerInfoSectionsRecord.money
            : DEFAULT_CLIENT_SETTINGS.layout.playerInfoSections.money,
      },
    },
    terminal: {
      fontSize: clampNumber(readNumericSetting(terminalRecord.fontSize), 8, 32, DEFAULT_CLIENT_SETTINGS.terminal.fontSize),
      lineHeight: clampNumber(
        readNumericSetting(terminalRecord.lineHeight),
        1.2,
        2.2,
        DEFAULT_CLIENT_SETTINGS.terminal.lineHeight,
      ),
      maxHistoryLines: clampTerminalHistoryLines(
        readNumericSetting(terminalRecord.maxHistoryLines),
        DEFAULT_CLIENT_SETTINGS.terminal.maxHistoryLines,
      ),
      autoScroll:
        typeof terminalRecord.autoScroll === 'boolean'
          ? terminalRecord.autoScroll
          : DEFAULT_CLIENT_SETTINGS.terminal.autoScroll,
      wrapLines:
        typeof terminalRecord.wrapLines === 'boolean'
          ? terminalRecord.wrapLines
          : DEFAULT_CLIENT_SETTINGS.terminal.wrapLines,
    },
    minimap: {
      defaultMapType: isDefaultMapType(minimapRecord?.defaultMapType)
        ? minimapRecord.defaultMapType
        : DEFAULT_CLIENT_SETTINGS.minimap.defaultMapType,
      fontSize: clampNumber(
        readNumericSetting(minimapRecord?.fontSize),
        10,
        32,
        DEFAULT_CLIENT_SETTINGS.minimap.fontSize,
      ),
      paneHeight: clampNumber(
        readNumericSetting(minimapRecord?.paneHeight),
        10,
        32,
        DEFAULT_CLIENT_SETTINGS.minimap.paneHeight,
      ),
    },
    sidebar: {
      fontFamily: isSidebarFontFamily(sidebarRecord?.fontFamily)
        ? sidebarRecord.fontFamily
        : DEFAULT_CLIENT_SETTINGS.sidebar.fontFamily,
      fontSize: clampNumber(readNumericSetting(sidebarRecord?.fontSize), 8, 32, DEFAULT_CLIENT_SETTINGS.sidebar.fontSize),
    },
    keyBindings: normalizeKeyBindings(record.keyBindings),
    msdp: normalizeMsdpVariableMap(record.msdp),
  }
}

function normalizeAliases(value: unknown, emptyStateMessage?: string): AliasDefinition[] {
  if (!Array.isArray(value)) {
    if (emptyStateMessage) {
      throw new Error(emptyStateMessage)
    }

    return []
  }

  return value.map((entry, index) => normalizeAliasEntry(entry, index))
}

function normalizeTriggers(value: unknown, emptyStateMessage?: string): TriggerDefinition[] {
  if (!Array.isArray(value)) {
    if (emptyStateMessage) {
      throw new Error(emptyStateMessage)
    }

    return []
  }

  return value.map((entry, index) => normalizeTriggerEntry(entry, index))
}

function normalizeKeyBindings(value: unknown): KeyBindingDefinition[] {
  if (value === undefined) {
    return getDefaultKeyBindings()
  }

  if (!Array.isArray(value)) {
    return getDefaultKeyBindings()
  }

  return value.map((entry, index) => normalizeKeyBindingEntry(entry, index)).filter((entry) => entry !== null)
}

function normalizeAliasEntry(value: unknown, index: number): AliasDefinition {
  if (!value || typeof value !== 'object') {
    throw new Error(`Alias ${index + 1} is invalid.`)
  }

  const record = value as Record<string, unknown>
  const pattern = readOptionalString(record, ['pattern', 'name'])
  const expansion = readOptionalString(record, ['expansion', 'value', 'command'])

  if (!pattern?.trim() || !expansion?.trim()) {
    throw new Error(`Alias ${index + 1} must include both pattern and expansion.`)
  }

  return {
    id: readOptionalString(record, ['id'])?.trim() || createAutomationId('alias'),
    pattern,
    expansion,
    enabled: typeof record.enabled === 'boolean' ? record.enabled : true,
  }
}

function normalizeTriggerEntry(value: unknown, index: number): TriggerDefinition {
  if (!value || typeof value !== 'object') {
    throw new Error(`Trigger ${index + 1} is invalid.`)
  }

  const record = value as Record<string, unknown>
  const pattern = readOptionalString(record, ['pattern', 'match'])
  const action = readOptionalString(record, ['action', 'command', 'expansion'])

  if (!pattern?.trim() || !action?.trim()) {
    throw new Error(`Trigger ${index + 1} must include both pattern and action.`)
  }

  return {
    id: readOptionalString(record, ['id'])?.trim() || createAutomationId('trigger'),
    pattern,
    action,
    enabled: typeof record.enabled === 'boolean' ? record.enabled : true,
  }
}

function normalizeKeyBindingEntry(value: unknown, index: number): KeyBindingDefinition | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null
  }

  const record = value as Record<string, unknown>
  const code = readOptionalString(record, ['code'])?.trim() ?? ''
  const command = readOptionalString(record, ['command', 'action', 'input'])?.trim() ?? ''

  return {
    id: readOptionalString(record, ['id'])?.trim() || `keybind-imported-${index + 1}`,
    code,
    key: readOptionalString(record, ['key']) ?? '',
    command,
    enabled: typeof record.enabled === 'boolean' ? record.enabled : true,
  }
}

function readOptionalString(record: Record<string, unknown>, keys: string[]) {
  for (const key of keys) {
    const value = record[key]
    if (typeof value === 'string') {
      return value
    }
  }

  return undefined
}

function readNumericSetting(value: unknown) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value
  }

  return undefined
}

function clampNumber(value: number | undefined, minimum: number, maximum: number, fallback: number) {
  if (value === undefined) {
    return fallback
  }

  return Math.min(Math.max(value, minimum), maximum)
}

function clampTerminalHistoryLines(value: number | undefined, fallback = DEFAULT_TERMINAL_HISTORY_LINES) {
  if (value === undefined || !Number.isFinite(value)) {
    return fallback
  }

  return Math.max(1, Math.min(MAX_TERMINAL_HISTORY_LINES, Math.trunc(value)))
}

function clampSidebarWidthPercent(value: number | undefined, fallback = DEFAULT_CLIENT_SETTINGS.layout.sidebarWidthPercent) {
  if (value === undefined || !Number.isFinite(value)) {
    return fallback
  }

  return Math.max(15, Math.min(50, Math.trunc(value)))
}

function clampSidebarWidthPixels(value: number | undefined, fallback = DEFAULT_CLIENT_SETTINGS.layout.sidebarWidthPixels) {
  if (value === undefined || !Number.isFinite(value)) {
    return fallback
  }

  return Math.max(240, Math.min(960, Math.trunc(value)))
}

function clampChatPaneWidthPercent(value: number | undefined, fallback = DEFAULT_CLIENT_SETTINGS.layout.chatPaneWidthPercent) {
  if (value === undefined || !Number.isFinite(value)) {
    return fallback
  }

  return Math.max(15, Math.min(70, Math.trunc(value)))
}

function clampChatPaneWidthPixels(value: number | undefined, fallback = DEFAULT_CLIENT_SETTINGS.layout.chatPaneWidthPixels) {
  if (value === undefined || !Number.isFinite(value)) {
    return fallback
  }

  return Math.max(180, Math.min(1200, Math.trunc(value)))
}

function clampChatPaneHeightPercent(value: number | undefined, fallback = DEFAULT_CLIENT_SETTINGS.layout.chatPaneHeightPercent) {
  if (value === undefined || !Number.isFinite(value)) {
    return fallback
  }

  return Math.max(20, Math.min(100, Math.trunc(value)))
}

function clampChatPaneHeightPixels(value: number | undefined, fallback = DEFAULT_CLIENT_SETTINGS.layout.chatPaneHeightPixels) {
  if (value === undefined || !Number.isFinite(value)) {
    return fallback
  }

  return Math.max(160, Math.min(1600, Math.trunc(value)))
}

function clampGaugeWidthPercent(value: number | undefined, fallback = DEFAULT_LAYOUT_GAUGES.health.widthPercent) {
  if (value === undefined || !Number.isFinite(value)) {
    return fallback
  }

  return Math.max(15, Math.min(100, Math.trunc(value)))
}

function clampGaugeWidthPixels(value: number | undefined, fallback = DEFAULT_LAYOUT_GAUGES.health.widthPixels) {
  if (value === undefined || !Number.isFinite(value)) {
    return fallback
  }

  return Math.max(120, Math.min(960, Math.trunc(value)))
}

// MSDP captures retain raw MUD markup. Decode it before joining the ANSI
// terminal stream, just as ProtocolOutput does for ordinary game output.
function normalizeCapturedOutputText(value: string) {
  return normalizeTerminalText(convertLuminariColorCodes(value))
}

function normalizeTerminalText(value: string) {
  return value.replace(/\r\n/g, '\n').replace(/\r/g, '\n')
}

function splitStarWarsCommunicationText(value: string) {
  const normalizedValue = normalizeTerminalText(value)
  let terminalText = ''
  let chatText = ''

  for (const line of normalizedValue.split(/(?<=\n)/)) {
    const communicationStart = findStarWarsCommunicationStart(line)
    if (communicationStart === -1) {
      terminalText += line
      continue
    }

    terminalText += line.slice(0, communicationStart)
    chatText += line.slice(communicationStart)
  }

  return { terminalText, chatText }
}

function findStarWarsCommunicationStart(line: string) {
  // Star Wars uses several output formats for communication. Global channels
  // use `Name (CHANNEL): ...`, while role-play, group, guild, and staff
  // communication use labels such as `(RPMOTE)`, `says on your commlink`, or
  // `guildchats`. Keep this list explicit so ordinary room descriptions that
  // happen to contain parentheses are not moved to the chat pane.
  const channelMatch = /\((?:chat|auction|newbie|game|support|broadcast|shout|holonet|holler|ooc|commlink|clan|guild|wiznet|say|rsay|norpsay|norps|emote|rpmote|norpemote|nrpmote|tell|whisper|ask)\)(?::|\s)/i.exec(line)
  const directMatch = /\b(?:tells you|you tell|whispers to you|you whisper|asks you|you ask)\b/i.exec(line)
  const speechMatch = /\b(?:says?|exclaims?|asks?)\s+(?:in\s+[^,\r\n]+,|out of character,|to the group[,:]|on\s+[^,\r\n]*\bcommlink\b[,:]?|something(?:\s+[^\r\n]*)?\.)/i.exec(line)
  const questMatch = /\b(?:quest-says?|you quest-say)[,:]?/i.exec(line)
  const guildMatch = /\bguildchats?\b/i.exec(line)
  const clanMatch = /\b(?:clan|guild)\s*:/i.exec(line)
  const wiznetMatch = /\bwiznets?\b/i.exec(line)
  const matchIndex = Math.min(
    channelMatch?.index ?? Number.POSITIVE_INFINITY,
    directMatch?.index ?? Number.POSITIVE_INFINITY,
    speechMatch?.index ?? Number.POSITIVE_INFINITY,
    questMatch?.index ?? Number.POSITIVE_INFINITY,
    guildMatch?.index ?? Number.POSITIVE_INFINITY,
    clanMatch?.index ?? Number.POSITIVE_INFINITY,
    wiznetMatch?.index ?? Number.POSITIVE_INFINITY,
  )
  if (!Number.isFinite(matchIndex)) {
    return -1
  }

  const lineStart = line.lastIndexOf('\n', matchIndex) + 1
  const promptIndex = line.lastIndexOf('>', matchIndex)
  return promptIndex >= lineStart ? promptIndex + 1 : lineStart
}

function restoreStarWarsChatSpeaker(chatText: string, pendingSpeaker: string) {
  if (!pendingSpeaker || !/^\s*(?:@[a-z]|\t.)*\(/i.test(chatText)) {
    return chatText
  }

  return `${pendingSpeaker} ${chatText.trimStart()}`
}

function getPossibleStarWarsChatSpeaker(text: string) {
  const lastLine = normalizeTerminalText(text).split('\n').at(-1)?.trim() ?? ''
  const plainText = lastLine.replace(/(?:@[a-z]|\t.)/gi, '').trim()
  return /^[A-Za-z][A-Za-z0-9'_-]{1,31}$/.test(plainText) ? lastLine : ''
}

function scrollTerminalElementToBottom(terminal: HTMLElement | null) {
  if (!terminal) {
    return
  }

  terminal.scrollTop = terminal.scrollHeight
}

function trimTerminalOutputLines(value: string, maxHistoryLines: number) {
  const normalizedValue = normalizeTerminalText(value)
  const lineLimit = clampTerminalHistoryLines(maxHistoryLines)
  const lines = normalizedValue.split('\n')

  if (lines.length <= lineLimit) {
    return normalizedValue
  }

  return lines.slice(-lineLimit).join('\n')
}

function parsePositiveIntegerInput(value: string) {
  if (!value.trim()) {
    return null
  }

  const parsed = Number.parseInt(value, 10)
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null
}

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

function isSidebarFontFamily(value: unknown): value is SidebarFontFamily {
  return value === 'sans' || value === 'mono' || value === 'serif'
}

function isDefaultMapType(value: unknown): value is DefaultMapType {
  return value === 'graphic' || value === 'ascii'
}

function isSidebarWidthUnit(value: unknown): value is SidebarWidthUnit {
  return value === 'percent' || value === 'pixels'
}

function isAutoLoginMudId(value: unknown): value is AutoLoginProfile['mudId'] {
  return value === 'krynn' || value === 'faerun' || value === 'starwars'
}

function shouldOfferAutoLogin(mudId: string, autoLoginEnabled: boolean) {
  return autoLoginEnabled && isAutoLoginMudId(mudId)
}

function isChatPanePosition(value: unknown): value is ChatPanePosition {
  return value === 'column' || value === 'below-sidebar'
}

function normalizeChatPanePosition(value: unknown): ChatPanePosition {
  return value === 'below-sidebar' ? 'below-sidebar' : 'column'
}

function isLayoutColumnId(value: unknown): value is LayoutColumnId {
  return value === 'main' || value === 'sidebar' || value === 'chat'
}

function isLayoutColumnPosition(value: unknown): value is LayoutColumnPosition {
  return value === 'left' || value === 'center' || value === 'right'
}

function normalizeLayoutColumnOrder(value: unknown): LayoutColumnId[] {
  if (!Array.isArray(value) || value.length !== LAYOUT_COLUMN_OPTIONS.length || !value.every(isLayoutColumnId)) {
    return [...DEFAULT_CLIENT_SETTINGS.layout.columnOrder]
  }

  const uniqueColumns = new Set(value)
  return uniqueColumns.size === LAYOUT_COLUMN_OPTIONS.length ? [...value] : [...DEFAULT_CLIENT_SETTINGS.layout.columnOrder]
}

function isGaugeVisibilityMode(value: unknown): value is GaugeVisibilityMode {
  return value === 'never' || value === 'combat' || value === 'always'
}

function normalizeStandardGaugeSettings(value: unknown, fallback: StandardGaugeSettings): StandardGaugeSettings {
  const record = isObjectRecord(value) ? value : null

  return {
    visible: typeof record?.visible === 'boolean' ? record.visible : fallback.visible,
    widthUnit: isSidebarWidthUnit(record?.widthUnit) ? record.widthUnit : fallback.widthUnit,
    widthPercent: clampGaugeWidthPercent(readNumericSetting(record?.widthPercent), fallback.widthPercent),
    widthPixels: clampGaugeWidthPixels(readNumericSetting(record?.widthPixels), fallback.widthPixels),
  }
}

function normalizeCombatGaugeSettings(value: unknown, fallback: CombatGaugeSettings): CombatGaugeSettings {
  const record = isObjectRecord(value) ? value : null

  return {
    visibilityMode: isGaugeVisibilityMode(record?.visibilityMode) ? record.visibilityMode : fallback.visibilityMode,
    widthUnit: isSidebarWidthUnit(record?.widthUnit) ? record.widthUnit : fallback.widthUnit,
    widthPercent: clampGaugeWidthPercent(readNumericSetting(record?.widthPercent), fallback.widthPercent),
    widthPixels: clampGaugeWidthPixels(readNumericSetting(record?.widthPixels), fallback.widthPixels),
  }
}

function normalizeDefaultMudId(value: string | undefined) {
  const normalized = value?.trim()
  return normalized ? normalized : DEFAULT_CLIENT_SETTINGS.connection.defaultMudId
}

function normalizeMudHost(value: string | undefined) {
  const normalized = value?.trim()
  return normalized ? normalized : DEFAULT_CLIENT_SETTINGS.connection.customHost
}

function normalizeMudPort(value: number | undefined) {
  if (value === undefined || !Number.isFinite(value)) {
    return DEFAULT_CLIENT_SETTINGS.connection.customPort
  }

  return Math.max(1, Math.min(65535, Math.trunc(value)))
}

function getUrlMudId() {
  if (typeof window === 'undefined') {
    return undefined
  }

  const mudId = new URLSearchParams(window.location.search).get('mud')?.trim().toLowerCase()
  return mudId === 'custom' ? CUSTOM_MUD_VALUE : mudId
}

function resolveConnectionDefaults(settings: AppSettings, clientSettings: ClientSettings, requestedMudId?: string | null) {
  const validRequestedMudId = requestedMudId === CUSTOM_MUD_VALUE ||
    settings.connection.muds.some((mud) => mud.id === requestedMudId)
  const defaultMudId = validRequestedMudId ? requestedMudId : clientSettings.connection.defaultMudId

  if (defaultMudId === CUSTOM_MUD_VALUE) {
    return {
      selectedMudId: CUSTOM_MUD_VALUE,
      host: normalizeMudHost(clientSettings.connection.customHost),
      port: normalizeMudPort(clientSettings.connection.customPort),
    }
  }

  const preset = settings.connection.muds.find((mud) => mud.id === defaultMudId)
  if (preset) {
    return {
      selectedMudId: preset.id,
      host: preset.host,
      port: preset.port,
    }
  }

  const matchingPresetId = findMatchingMudPresetId(
    settings.connection.muds,
    settings.connection.defaultHost,
    settings.connection.defaultPort,
  )

  return {
    selectedMudId: matchingPresetId ?? CUSTOM_MUD_VALUE,
    host: settings.connection.defaultHost,
    port: settings.connection.defaultPort,
  }
}

function getCustomMudOptionLabel(settings: ClientSettings) {
  const name = settings.connection.customMudName.trim()
  return name.length > 0 ? name : 'Custom'
}

function getVisibleSidebarTabs(layoutSettings: ClientSettings['layout'], isStarWarsConnection: boolean, isKrynnConnection = false) {
  return SIDEBAR_TABS.filter((tab) => (isStarWarsConnection || tab.id !== 'gear') && (isKrynnConnection || (tab.id !== 'roomContents' && tab.id !== 'clan')) && layoutSettings.sidebarTabs[tab.id])
}

function getDefaultSidebarTab(settings: ClientSettings, isStarWarsConnection: boolean): SidebarTabId {
  return getVisibleSidebarTabs(settings.layout, isStarWarsConnection)[0]?.id ?? 'character'
}

function getVisibleMapPanelTabs(layoutSettings: ClientSettings['layout']) {
  return MAP_PANEL_TABS.filter((tab) => layoutSettings.mapPanels[tab.id])
}

function getDefaultMapPanelTab(settings: ClientSettings): MapPanelTabId {
  const preferredTab = settings.minimap.defaultMapType === 'ascii' ? 'ascii' : 'graphic'

  if (settings.layout.mapPanels[preferredTab]) {
    return preferredTab
  }

  return getVisibleMapPanelTabs(settings.layout)[0]?.id ?? preferredTab
}

function getGaugeWidthValue(settings: GaugeSizeSettings) {
  return settings.widthUnit === 'percent' ? `${settings.widthPercent}%` : `${settings.widthPixels}px`
}

function shouldRenderCombatGauge(mode: GaugeVisibilityMode, combatGaugeDataAvailable: boolean) {
  if (mode === 'never') {
    return false
  }

  if (mode === 'always') {
    return true
  }

  return combatGaugeDataAvailable
}

function readChunkedCookie(name: string) {
  if (typeof document === 'undefined') {
    return null
  }

  const cookies = parseCookieMap(document.cookie)
  const singleValue = cookies.get(name)
  if (singleValue !== undefined) {
    return decodeURIComponent(singleValue)
  }

  const countText = cookies.get(`${name}.count`)
  if (!countText) {
    return null
  }

  const count = Number(countText)
  if (!Number.isInteger(count) || count < 1) {
    return null
  }

  let combined = ''
  for (let index = 0; index < count; index += 1) {
    const chunk = cookies.get(`${name}.${index}`)
    if (chunk === undefined) {
      return null
    }

    combined += chunk
  }

  return decodeURIComponent(combined)
}

function writeChunkedCookie(name: string, rawValue: string) {
  if (typeof document === 'undefined') {
    return
  }

  clearCookieGroup(name)

  const encodedValue = encodeURIComponent(rawValue)
  const chunks = []
  for (let index = 0; index < encodedValue.length; index += AUTOMATION_COOKIE_CHUNK_SIZE) {
    chunks.push(encodedValue.slice(index, index + AUTOMATION_COOKIE_CHUNK_SIZE))
  }

  if (chunks.length <= 1) {
    setCookieValue(name, encodedValue)
    return
  }

  setCookieValue(`${name}.count`, String(chunks.length))
  chunks.forEach((chunk, index) => {
    setCookieValue(`${name}.${index}`, chunk)
  })
}

function clearCookieGroup(name: string) {
  if (typeof document === 'undefined') {
    return
  }

  const cookies = parseCookieMap(document.cookie)
  for (const cookieName of cookies.keys()) {
    if (cookieName === name || cookieName === `${name}.count` || cookieName.startsWith(`${name}.`)) {
      expireCookie(cookieName)
    }
  }
}

function setCookieValue(name: string, value: string) {
  document.cookie = `${name}=${value}; max-age=${AUTOMATION_COOKIE_MAX_AGE}; path=/; SameSite=Lax`
}

function expireCookie(name: string) {
  document.cookie = `${name}=; max-age=0; path=/; SameSite=Lax`
}

function parseCookieMap(cookieHeader: string) {
  const cookies = new Map<string, string>()
  if (!cookieHeader.trim()) {
    return cookies
  }

  for (const entry of cookieHeader.split(/;\s*/)) {
    const separatorIndex = entry.indexOf('=')
    if (separatorIndex <= 0) {
      continue
    }

    const key = entry.slice(0, separatorIndex)
    const value = entry.slice(separatorIndex + 1)
    cookies.set(key, value)
  }

  return cookies
}

function downloadJsonFile(filename: string, payload: unknown) {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}

function pluralize(count: number) {
  return count === 1 ? '' : 's'
}

function formatCharacterHeading(characterName?: string, title?: string) {
  const trimmedName = characterName?.trim()
  const trimmedTitle = title?.trim()

  if (!trimmedTitle) {
    return trimmedName || 'Unknown adventurer'
  }

  if (!trimmedName) {
    return trimmedTitle
  }

  const normalizedName = trimmedName.toLowerCase()
  const normalizedTitle = trimmedTitle.toLowerCase()

  if (normalizedTitle.includes(normalizedName)) {
    return trimmedTitle
  }

  return `${trimmedName} ${trimmedTitle}`
}

type StatusBarProps = {
  bar: BarConfig
}

function StatusBar({ bar }: StatusBarProps) {
  return (
    <div
      className="status-bar"
      style={
        {
          '--status-bar-width': bar.widthValue,
        } as CSSProperties
      }
    >
      <div
        className={`bar-track bar-state-${bar.availabilityKind}`}
        role="meter"
        aria-label={bar.ariaLabel}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(bar.percentage)}
        title={bar.ariaLabel}
      >
        <div className={`bar-fill ${bar.accentClass}`} style={{ width: `${bar.percentage}%` }} />
        <div className="bar-overlay">
          <span className="bar-label">{bar.label}</span>
          <span className="bar-counter">{bar.valueText}</span>
        </div>
      </div>
    </div>
  )
}

function StarWarsResourceInfo({ mudState }: { mudState: MudState }) {
  const resources = [
    { label: 'Bacta', value: formatInfoNumber(mudState.bacta) },
    { label: 'Power cells', value: formatInfoNumber(mudState.powerCells) },
    {
      label: 'Main ammo',
      value: formatWeaponAmmo(
        mudState.ammoMainType,
        mudState.ammoMain,
        mudState.ammoMainMax,
        mudState.weaponMainEquipped,
      ),
    },
    {
      label: 'Offhand ammo',
      value: formatWeaponAmmo(
        mudState.ammoOffhandType,
        mudState.ammoOffhand,
        mudState.ammoOffhandMax,
        mudState.weaponOffhandEquipped,
      ),
    },
    {
      label: 'Actions',
      value: formatActionEconomy(mudState.actionStandard, mudState.actionMove, mudState.actionQuick),
    },
  ]

  return (
    <div className="star-wars-resource-info" aria-label="Star Wars resources">
      {resources.map((resource) => (
        <div className="star-wars-resource-info-item" key={resource.label}>
          <span className="star-wars-resource-info-label">{resource.label}</span>
          <strong className="star-wars-resource-info-value">{resource.value}</strong>
        </div>
      ))}
    </div>
  )
}

type GearSlotId =
  | 'head'
  | 'face'
  | 'ears'
  | 'neck'
  | 'shoulders'
  | 'torso'
  | 'back'
  | 'arms'
  | 'wrists'
  | 'hands'
  | 'fingers'
  | 'waist'
  | 'legs'
  | 'feet'
  | 'mainHand'
  | 'offHand'

type GearConditionState = 'empty' | 'unknown' | 'repaired' | 'damaged' | 'badly-damaged' | 'broken'

const GEAR_SLOT_DEFINITIONS: Array<{ id: GearSlotId; key: string; label: string }> = [
  { id: 'head', key: 'HEAD', label: 'Head' },
  { id: 'face', key: 'FACE', label: 'Face' },
  { id: 'ears', key: 'EARS', label: 'Ears' },
  { id: 'neck', key: 'NECK', label: 'Neck' },
  { id: 'shoulders', key: 'SHOULDERS', label: 'Shoulders' },
  { id: 'torso', key: 'TORSO', label: 'Torso' },
  { id: 'back', key: 'BACK', label: 'Back' },
  { id: 'arms', key: 'ARMS', label: 'Arms' },
  { id: 'wrists', key: 'WRISTS', label: 'Wrists' },
  { id: 'hands', key: 'HANDS', label: 'Hands' },
  { id: 'fingers', key: 'FINGERS', label: 'Fingers' },
  { id: 'waist', key: 'WAIST', label: 'Waist' },
  { id: 'legs', key: 'LEGS', label: 'Legs' },
  { id: 'feet', key: 'FEET', label: 'Feet' },
  { id: 'mainHand', key: 'MAIN_HAND', label: 'Main hand' },
  { id: 'offHand', key: 'OFF_HAND', label: 'Off-hand' },
]

const GEAR_CONDITION_LEGEND: Array<{ state: GearConditionState; label: string }> = [
  { state: 'repaired', label: 'Fully repaired' },
  { state: 'damaged', label: 'Damaged' },
  { state: 'badly-damaged', label: 'Badly damaged' },
  { state: 'broken', label: 'Broken' },
  { state: 'empty', label: 'No gear' },
]

function GearPanel({ value }: { value?: MudValue }) {
  const conditions = parseGearConditions(value)
  const hasData = GEAR_SLOT_DEFINITIONS.some(({ id }) => conditions[id] !== undefined)

  if (!hasData) {
    return <EmptyTabMessage message="No gear condition data reported yet." />
  }

  return (
    <div className="gear-panel" aria-label="Gear condition">
      <div className="gear-legend" aria-label="Gear condition legend">
        {GEAR_CONDITION_LEGEND.map((entry) => (
          <span className="gear-legend-item" key={entry.state}>
            <span className={`gear-legend-swatch gear-slot-${entry.state}`} aria-hidden="true" />
            {entry.label}
          </span>
        ))}
      </div>

      <svg className="gear-wireframe" viewBox="0 0 240 380" role="img" aria-label="Character gear wireframe">
        <GearSvgSlot id="back" conditions={conditions}>
          <path className="gear-slot-shape gear-wireframe-back" d="M80 95C67 104 60 126 59 160L74 220H166L181 160C180 126 173 104 160 95Z" />
        </GearSvgSlot>
        <GearSvgSlot id="head" conditions={conditions}>
          <circle className="gear-slot-shape" cx="120" cy="42" r="27" />
        </GearSvgSlot>
        <GearSvgSlot id="ears" conditions={conditions}>
          <circle className="gear-slot-shape" cx="91" cy="45" r="7" />
          <circle className="gear-slot-shape" cx="149" cy="45" r="7" />
        </GearSvgSlot>
        <GearSvgSlot id="face" conditions={conditions}>
          <path className="gear-slot-shape" d="M101 39C105 28 135 28 139 39V60C134 70 106 70 101 60Z" />
        </GearSvgSlot>
        <GearSvgSlot id="neck" conditions={conditions}>
          <rect className="gear-slot-shape" x="106" y="66" width="28" height="22" rx="5" />
        </GearSvgSlot>
        <GearSvgSlot id="shoulders" conditions={conditions}>
          <path className="gear-slot-shape" d="M81 86H159L174 104H66Z" />
        </GearSvgSlot>
        <GearSvgSlot id="torso" conditions={conditions}>
          <path className="gear-slot-shape" d="M82 96L106 86H134L158 96L166 218H74Z" />
        </GearSvgSlot>
        <GearSvgSlot id="arms" conditions={conditions}>
          <path className="gear-slot-shape" d="M80 96L66 105L40 161L54 168L88 116ZM160 96L174 105L200 161L186 168L152 116Z" />
        </GearSvgSlot>
        <GearSvgSlot id="wrists" conditions={conditions}>
          <rect className="gear-slot-shape" x="44" y="155" width="18" height="14" rx="3" />
          <rect className="gear-slot-shape" x="178" y="155" width="18" height="14" rx="3" />
        </GearSvgSlot>
        <GearSvgSlot id="hands" conditions={conditions}>
          <path className="gear-slot-shape" d="M38 165L51 162L59 175L48 185L37 179ZM202 165L189 162L181 175L192 185L203 179Z" />
        </GearSvgSlot>
        <GearSvgSlot id="fingers" conditions={conditions}>
          <circle className="gear-slot-shape" cx="39" cy="184" r="7" />
          <circle className="gear-slot-shape" cx="201" cy="184" r="7" />
        </GearSvgSlot>
        <GearSvgSlot id="mainHand" conditions={conditions}>
          <path className="gear-slot-shape gear-wireframe-hand" d="M31 174L23 166L18 171L27 184Z" />
        </GearSvgSlot>
        <GearSvgSlot id="offHand" conditions={conditions}>
          <path className="gear-slot-shape gear-wireframe-hand" d="M209 174L217 166L222 171L213 184Z" />
        </GearSvgSlot>
        <GearSvgSlot id="waist" conditions={conditions}>
          <rect className="gear-slot-shape" x="73" y="212" width="94" height="20" rx="5" />
        </GearSvgSlot>
        <GearSvgSlot id="legs" conditions={conditions}>
          <path className="gear-slot-shape" d="M76 229H116L113 322H79ZM124 229H164L161 322H127Z" />
        </GearSvgSlot>
        <GearSvgSlot id="feet" conditions={conditions}>
          <path className="gear-slot-shape" d="M79 315H113L118 337H73L66 329Z" />
          <path className="gear-slot-shape" d="M127 315H161L174 329L167 337H122Z" />
        </GearSvgSlot>
      </svg>

      <div className="gear-slot-list" role="list" aria-label="Gear slot conditions">
        {GEAR_SLOT_DEFINITIONS.map(({ id, label }) => {
          const condition = conditions[id]
          const state = getGearConditionState(condition)
          return (
            <div className={`gear-slot-status gear-slot-${state}`} key={id} role="listitem">
              <span>{label}</span>
              <strong>{formatGearCondition(condition)}</strong>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function GearSvgSlot({
  id,
  conditions,
  children,
}: {
  id: GearSlotId
  conditions: Partial<Record<GearSlotId, number>>
  children: ReactNode
}) {
  const condition = conditions[id]
  const state = getGearConditionState(condition)
  return (
    <g className={`gear-slot-group gear-slot-${state}`} aria-label={`${getGearSlotLabel(id)}: ${formatGearCondition(condition)}`}>
      <title>{`${getGearSlotLabel(id)}: ${formatGearCondition(condition)}`}</title>
      {children}
    </g>
  )
}

function parseGearConditions(value: MudValue | undefined): Partial<Record<GearSlotId, number>> {
  if (!isMudRecord(value)) {
    return {}
  }

  const conditions: Partial<Record<GearSlotId, number>> = {}
  for (const definition of GEAR_SLOT_DEFINITIONS) {
    const rawValue = readAnyKey(value, [definition.key, definition.id])
    const condition = parseGearCondition(rawValue)
    if (condition !== undefined) {
      conditions[definition.id] = condition
    }
  }
  return conditions
}

function parseGearCondition(value: MudValue | undefined) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Math.max(-1, Math.min(100, Math.round(value)))
  }

  if (typeof value === 'string' && /^-?\d+$/.test(value.trim())) {
    return Math.max(-1, Math.min(100, Number(value)))
  }

  return undefined
}

function getGearConditionState(condition: number | undefined): GearConditionState {
  if (condition === undefined) {
    return 'unknown'
  }
  if (condition < 0) {
    return 'empty'
  }
  if (condition <= 0) {
    return 'broken'
  }
  if (condition < 40) {
    return 'badly-damaged'
  }
  if (condition < 100) {
    return 'damaged'
  }
  return 'repaired'
}

function formatGearCondition(condition: number | undefined) {
  if (condition === undefined) {
    return 'Unknown'
  }
  if (condition < 0) {
    return 'Empty'
  }
  if (condition <= 0) {
    return 'Broken (0%)'
  }
  return `${condition}%`
}

function getGearSlotLabel(id: GearSlotId) {
  return GEAR_SLOT_DEFINITIONS.find((definition) => definition.id === id)?.label ?? id
}

type StatProps = {
  label: string
  value?: string | number
}

type MudValuePanelProps = {
  value?: MudValue
  emptyMessage: string
}

function Stat({ label, value }: StatProps) {
  if (typeof value === 'string') {
    return (
      <>
        <dt>{label}</dt>
        <dd dangerouslySetInnerHTML={{ __html: renderMudHtml(value || '—') }} />
      </>
    )
  }

  return (
    <>
      <dt>{label}</dt>
      <dd>{value !== undefined ? value : '—'}</dd>
    </>
  )
}

function EmptyTabMessage({ message }: { message: string }) {
  return <p className="tab-empty-message">{message}</p>
}

type AffectsPanelProps = {
  value?: MudValue
  cooldowns?: MudValue
  starWarsMode: boolean
}

type AffectEntry = {
  nameText: string
  isNameMissing: boolean
  durationText?: string
  detailLines: string[]
  supplementaryLines: string[]
}

function AffectsPanel({ value, cooldowns, starWarsMode }: AffectsPanelProps) {
  if (value === undefined || value === null) {
    if (starWarsMode && cooldowns !== undefined && cooldowns !== null) {
      return <StarWarsAffectsPanel affects={[]} cooldowns={parseStarWarsCooldownEntries(cooldowns)} />
    }
    return <EmptyTabMessage message="No affects reported yet." />
  }

  const affects = mergeAffectEntries(parseAffectEntries(value))

  if (starWarsMode) {
    return <StarWarsAffectsPanel affects={affects} cooldowns={parseStarWarsCooldownEntries(cooldowns)} />
  }

  if (affects.length === 0) {
    return <MudValuePanel value={value} emptyMessage="No affects reported yet." />
  }

  return (
    <div className="affects-panel" role="list" aria-label="Active affects">
      {affects.map((affect, index) => (
        <AffectRow key={`${affect.nameText || 'affect'}-${index}`} affect={affect} />
      ))}
    </div>
  )
}

function StarWarsAffectsPanel({ affects, cooldowns }: { affects: AffectEntry[]; cooldowns: AffectEntry[] }) {
  return (
    <div className="affects-panel affects-panel-starwars">
      <AffectSection title="Affects" entries={affects} emptyMessage="No active affects." />
      <AffectSection title="Cooldowns" entries={cooldowns} emptyMessage="No active cooldowns." />
    </div>
  )
}

function AffectSection({ title, entries, emptyMessage }: { title: string; entries: AffectEntry[]; emptyMessage: string }) {
  return (
    <section className="affect-section" aria-label={title}>
      <h3>{title}</h3>
      {entries.length > 0 ? (
        <div className="affect-section-list" role="list">
          {entries.map((affect, index) => (
            <AffectRow key={`${title}-${affect.nameText || 'entry'}-${index}`} affect={affect} />
          ))}
        </div>
      ) : (
        <p className="affect-section-empty">{emptyMessage}</p>
      )}
    </section>
  )
}

function parseStarWarsCooldownEntries(value?: MudValue): AffectEntry[] {
  if (typeof value !== 'string') {
    return value === undefined || value === null ? [] : mergeAffectEntries(parseAffectEntries(value))
  }

  return value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const match = line.match(/^(\d+)\s+(.+)$/)
      return {
        nameText: match?.[2] ?? line,
        isNameMissing: false,
        durationText: match?.[1],
        detailLines: [],
        supplementaryLines: [],
      }
    })
}

function AffectRow({ affect }: { affect: AffectEntry }) {
  const className = [
    'affect-card',
    affect.isNameMissing ? 'affect-card-missing-name' : null,
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <article className={className} role="listitem">
      <div className="affect-card-header">
        <span className="affect-card-name">{affect.nameText}</span>
        {affect.durationText ? <span className="affect-duration-badge">{affect.durationText}</span> : null}
      </div>

      {affect.detailLines.length > 0 ? (
        <div className="affect-detail-list">
          {affect.detailLines.map((line, index) => (
            <p key={`${line}-${index}`} className="affect-detail-line">
              {line}
            </p>
          ))}
        </div>
      ) : null}

      {affect.supplementaryLines.length > 0 ? (
        <div className="affect-note-list">
          {affect.supplementaryLines.map((line, index) => (
            <p key={`${line}-${index}`} className={line.startsWith('Other: ') ? 'affect-unknown-fields' : 'affect-raw-text'}>
              {line}
            </p>
          ))}
        </div>
      ) : null}
    </article>
  )
}

type GroupPanelProps = {
  value: MudValue
}

type GroupMember = {
  nameText: string
  levelText?: string
  isNameMissing: boolean
  isLeader: boolean
  leaderText?: string
  statusText?: string
  combatStatsText?: string
  resources: GroupResource[]
  rawText?: string
  unknownFieldsText?: string
}

type GroupResource = {
  id: 'health' | 'movement' | 'experience' | 'pet-xp' | 'training'
  label: string
  valueText: string
  percentage: number
  availabilityKind: 'present' | 'empty'
}

function GroupPanel({ value }: GroupPanelProps) {
  const members = parseGroupMembers(value)

  if (members.length === 0) {
    return <MudValuePanel value={value} emptyMessage="No group data reported yet." />
  }

  return (
    <div className="group-panel" role="list" aria-label="Group members">
      {members.map((member, index) => (
        <GroupMemberRow key={`${member.nameText || 'member'}-${index}`} member={member} />
      ))}
    </div>
  )
}

function GroupMemberRow({ member }: { member: GroupMember }) {
  const className = [
    'group-member',
    member.isNameMissing ? 'group-member-missing-name' : null,
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <article className={className} role="listitem">
      <div className="group-member-header">
        <span className="group-member-identity">
          <span className="group-member-name">{member.nameText}</span>
          {member.levelText ? <span className="group-member-level">{member.levelText}</span> : null}
        </span>
        {member.leaderText ? <span className="group-leader-badge">{member.leaderText}</span> : null}
      </div>

      {member.statusText ? (
        <div className="group-status-line">
          <span>Status</span>
          <strong>{member.statusText}</strong>
        </div>
      ) : null}

      {member.rawText ? <p className="group-raw-text">{member.rawText}</p> : null}

      {member.combatStatsText ? <p className="group-combat-stats">{member.combatStatsText}</p> : null}

      {member.resources.length > 0 ? (
        <div className="group-resources">
          {member.resources.map((resource) => (
            <GroupResourceView key={resource.id} resource={resource} />
          ))}
        </div>
      ) : null}

    </article>
  )
}

function GroupResourceView({ resource }: { resource: GroupResource }) {
  return (
    <div
      className={`group-resource group-resource-${resource.id} group-resource-${resource.availabilityKind}`}
      aria-label={`${resource.label} ${resource.valueText}`}
    >
      <div className="group-resource-header">
        <span>{resource.label}</span>
        <strong>{resource.valueText}</strong>
      </div>
      <div className="group-resource-track" aria-hidden="true">
        <span style={{ width: `${resource.percentage}%` }} />
      </div>
    </div>
  )
}

type QuestInfoPanelProps = {
  historyValue?: MudValue
  onRequestHistory?: (command: string) => void
  value: MudValue
  detailsEnabled: boolean
  modalEnabled?: boolean
  onOutput?: (text: string) => void
}

function QuestInfoPanel({ value, detailsEnabled, modalEnabled = true, onOutput, historyValue, onRequestHistory }: QuestInfoPanelProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const normalizedValue = normalizeQuestValue(value)
  const selectedQuest = detailsEnabled && modalEnabled
    ? parseQuestEntries(normalizedValue).find((quest) => quest.id === selectedId)
    : undefined
  // A completed/abandoned quest must not leave stale details open or reopen later.
  if (selectedId !== null && !selectedQuest) setSelectedId(null)
  return (
    <div className="tab-inline-output quest-html-output">
      {renderQuestNode(normalizedValue, detailsEnabled ? (quest) => { if (modalEnabled) setSelectedId(quest.id); else onOutput?.(formatQuestDetailsOutput(quest)) } : undefined, modalEnabled)}
      {selectedQuest ? <QuestDetailsModal quest={selectedQuest} onClose={() => setSelectedId(null)} /> : null}
      {detailsEnabled && onRequestHistory ? <QuestHistoryBrowser value={historyValue} modalEnabled={modalEnabled} onRequest={onRequestHistory} /> : null}
    </div>
  )
}

type QuestHistoryEntry = { questId: number; name: string; available: boolean }
type QuestHistoryData = {
  id: string; kind: 'list' | 'detail'; error?: string
  entries: QuestHistoryEntry[]; total: number; page: number; pages: number
  quest?: { questId: number; name: string; description: string; info: string; completion: string }
}

function parseQuestHistory(value: MudValue | undefined): QuestHistoryData | null {
  if (value === undefined) return null
  const data = normalizeQuestValue(value)
  if (!isMudRecord(data) || typeof data.id !== 'string' || (data.kind !== 'list' && data.kind !== 'detail')) return null
  const number = (value: MudValue | undefined, fallback: number) => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : fallback
  const entries = Array.isArray(data.entries) ? data.entries.flatMap((entry): QuestHistoryEntry[] => {
    if (!isMudRecord(entry) || typeof entry.name !== 'string' || number(entry.questId, -1) < 0) return []
    return [{ questId: entry.questId as number, name: entry.name, available: entry.available === true }]
  }) : []
  const text = (value: MudValue | undefined) => typeof value === 'string' ? value : ''
  return { id: data.id, kind: data.kind, error: typeof data.error === 'string' ? data.error : undefined,
    entries, total: number(data.total, entries.length), page: number(data.page, 0), pages: Math.max(1, number(data.pages, 1)),
    quest: data.kind === 'detail' && number(data.questId, -1) >= 0 && typeof data.name === 'string'
      ? { questId: data.questId as number, name: data.name, description: text(data.description), info: text(data.info), completion: text(data.completion) } : undefined }
}

function QuestHistoryTextLink({ children, onClick, disabled = false }: { children: ReactNode; onClick: () => void; disabled?: boolean }) {
  return <a href="#quest-history" className="quest-history-link" aria-disabled={disabled || undefined}
    onClick={(event) => { event.preventDefault(); if (!disabled) onClick() }}>{children}</a>
}

function QuestHistoryContent({ data, pending, onSelect, onPage }: {
  data: QuestHistoryData | null; pending: boolean; onSelect: (id: number) => void; onPage: (page: number) => void
}) {
  return <>
    {pending ? <p role="status">Loading quest history…</p> : null}
    {data?.error ? <p role="alert">{data.error}</p> : null}
    {data?.quest ? <>
      <p>Completed quest</p>
      {data.quest.description ? <div>{renderWebTextBlocks(data.quest.description)}</div> : null}
      <h3>Quest information</h3>
      <div>{renderWebTextBlocks(data.quest.info || 'No quest information is available.')}</div>
      {data.quest.completion ? <><h3>Completion</h3><div>{renderWebTextBlocks(data.quest.completion)}</div></> : null}
    </> : data?.kind === 'list' && !data.error ? <>
      <p>{data.total} completed {data.total === 1 ? 'quest' : 'quests'}</p>
      {data.entries.length ? <ul className="quest-history-list">{data.entries.map((quest, index) => <li key={`${quest.questId}:${index}`}>
        {quest.available ? <QuestHistoryTextLink disabled={pending} onClick={() => onSelect(quest.questId)}>
          <span dangerouslySetInnerHTML={{ __html: renderMudHtml(quest.name) }} />
        </QuestHistoryTextLink> : <span>{quest.name} (no longer available)</span>}
      </li>)}</ul> : <p>You haven’t completed any quests yet.</p>}
      {data.pages > 1 ? <nav aria-label="Quest history pages">
        {data.page > 0 ? <QuestHistoryTextLink disabled={pending} onClick={() => onPage(data.page - 1)}>Previous</QuestHistoryTextLink> : null}
        <span> Page {data.page + 1} of {data.pages} </span>
        {data.page + 1 < data.pages ? <QuestHistoryTextLink disabled={pending} onClick={() => onPage(data.page + 1)}>Next</QuestHistoryTextLink> : null}
      </nav> : null}
    </> : null}
  </>
}

function QuestHistoryBrowser({ value, modalEnabled, onRequest }: { value?: MudValue; modalEnabled: boolean; onRequest: (command: string) => void }) {
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState(false)
  const [result, setResult] = useState<QuestHistoryData | null>(null)
  const [listing, setListing] = useState<QuestHistoryData | null>(null)
  const [previousValue, setPreviousValue] = useState(value)
  if (value !== previousValue) {
    setPreviousValue(value)
    const data = parseQuestHistory(value)
    if (data) {
      setResult(data)
      if (data.kind === 'list' && !data.error) setListing(data)
      setPending(false)
    }
  }
  if (open && !modalEnabled) setOpen(false)
  function request(command: string) { setPending(true); onRequest(command) }
  return <>
    <p className="quest-history-footer"><QuestHistoryTextLink onClick={() => {
      if (!modalEnabled) { onRequest('quest history'); return }
      setOpen(true); setResult(null); request('quest webhistory 0')
    }}>Quest history</QuestHistoryTextLink></p>
    {open && modalEnabled ? <WebOutputModal
      title={result?.quest ? <span dangerouslySetInnerHTML={{ __html: renderMudHtml(result.quest.name) }} /> : 'Quest history'}
      titleId="quest-history-title" closeLabel="Close quest history" onClose={() => setOpen(false)}>
      {result?.kind === 'detail' ? <p><QuestHistoryTextLink onClick={() => { setResult(listing); setPending(false) }}>Back to quest history</QuestHistoryTextLink></p> : null}
      <QuestHistoryContent data={result} pending={pending}
        onSelect={(id) => request(`quest webhistorydetail ${id}`)} onPage={(page) => request(`quest webhistory ${page}`)} />
    </WebOutputModal> : null}
  </>
}

function WebOutputModal({ title, titleId, closeLabel, className = '', hideCloseButton = false, onClose, children }: {
  title: ReactNode; titleId: string; closeLabel: string; className?: string; hideCloseButton?: boolean; onClose: () => void; children: ReactNode
}) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = dialogRef.current
    if (dialog && !dialog.open) dialog.showModal()
    return () => { dialog?.close() }
  }, [])

  return (
    <dialog
      ref={dialogRef}
      className={`panel quest-details-modal ${className}`}
      aria-labelledby={titleId}
      onClose={(event) => {
        // Strict Mode closes/reopens the same element. Its queued cleanup close
        // event must not dismiss a dialog that has already reopened.
        if (!event.currentTarget.open) onClose()
      }}
      onCancel={(event) => { event.preventDefault(); onClose() }}
      onClick={(event) => { if (event.target === event.currentTarget) {
        const bounds = event.currentTarget.getBoundingClientRect()
        if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) onClose()
      } }}
    >
      <header className="quest-details-header">
        <h2 id={titleId}>{title}</h2>
        {!hideCloseButton ? <button type="button" onClick={onClose} aria-label={closeLabel} autoFocus>Close</button> : null}
      </header>
      {children}
    </dialog>
  )
}

function QuestDetailsModal({ quest, onClose }: { quest: QuestEntry; onClose: () => void }) {
  return (
    <WebOutputModal title={<span dangerouslySetInnerHTML={{ __html: renderMudHtml(quest.name ?? 'Quest details') }} />}
      titleId="quest-details-title" closeLabel="Close quest details" onClose={onClose}>
      {quest.description ? <div className="quest-details-description">{renderWebTextBlocks(quest.description)}</div> : null}
      <dl className="quest-details-facts">
        {quest.type ? <><dt>Quest type</dt><dd>{renderWebTextBlocks(quest.type)}</dd></> : null}
        {quest.progress ? <><dt>Progress</dt><dd>{quest.progress.label}{quest.progress.percentage === 100 ? ' — Objectives complete' : ''}</dd></> : null}
        {quest.targets ? <><dt>Targets</dt><dd>{renderWebTextBlocks(quest.targets)}</dd></> : null}
        {quest.timeRemaining !== undefined && quest.timeRemaining > 0 ? <><dt>Time remaining</dt><dd>{quest.timeRemaining} {quest.timeRemaining === 1 ? 'turn' : 'turns'}</dd></> : null}
      </dl>
      <section aria-labelledby="quest-journal-title">
        <h3 id="quest-journal-title">Quest journal</h3>
        {quest.info ? <div className="quest-details-journal">{renderWebTextBlocks(quest.info)}</div> : <p className="quest-empty">No additional quest details were reported by the server.</p>}
      </section>
      {quest.dialogueCommands ? <p>Dialogue commands: <strong>{quest.dialogueCommands}</strong></p> : null}
    </WebOutputModal>
  )
}

type RoomEntity = { target: string; name: string; kind: 'mob' | 'object' | 'player' | 'harvest'; takeable: boolean }
type RoomContents = { room: number; entries: RoomEntity[] }

function parseRoomContents(value: MudValue | undefined): RoomContents | null {
  if (value === undefined) return null
  const parsed = normalizeQuestValue(value)
  if (!isMudRecord(parsed) || typeof parsed.room !== 'number' || !Number.isSafeInteger(parsed.room) || !Array.isArray(parsed.entries)) return null
  const entries = parsed.entries.flatMap((entry): RoomEntity[] => {
    if (!isMudRecord(entry) || !['mob', 'object', 'player', 'harvest'].includes(String(entry.kind)) || typeof entry.name !== 'string' || typeof entry.target !== 'string') return []
    const kind = entry.kind as RoomEntity['kind']
    if (kind === 'harvest' ? entry.target !== `}h${parsed.room}` : !(kind === 'object' ? /^}o[1-9][0-9]*$/ : /^}c[1-9][0-9]*$/).test(entry.target)) return []
    return [{ target: entry.target, name: entry.name, kind, takeable: kind === 'object' && entry.takeable === true }]
  })
  return { room: parsed.room, entries }
}

function roomEntityActions(entity: RoomEntity): { label: string; command: string }[] {
  if (entity.kind === 'harvest') return [{ label: 'Harvest', command: 'harvest' }]
  if (entity.kind === 'mob') return [{ label: 'Attack', command: 'kill' }, { label: 'Fire', command: 'fire' }, { label: 'Lore', command: 'lore' }, { label: 'Look', command: 'look' }]
  if (entity.kind === 'player') return [{ label: 'Look', command: 'look' }]
  return [{ label: 'Look', command: 'look' }, { label: 'Examine', command: 'examine' }, { label: 'Read', command: 'read' }, ...(entity.takeable ? [{ label: 'Get', command: 'get' }] : [])]
}

function RoomContentsPanel({ value, currentRoom, connected, onAction }: {
  value: MudValue | undefined; currentRoom: number | undefined; connected: boolean; onAction: (command: string) => void
}) {
  const [selected, setSelected] = useState<string | null>(null)
  const contents = parseRoomContents(value)
  const valid = connected && contents !== null && contents.room === currentRoom
  const selectedEntity = valid ? contents.entries.find((entry) => entry.target === selected) : undefined
  if (selected !== null && !selectedEntity) setSelected(null)
  if (!valid || !contents) return <EmptyTabMessage message="Waiting for current room contents…" />
  if (!contents.entries.length) return <EmptyTabMessage message="No visible creatures, objects, players, or harvest nodes in this room." />
  return <div className="room-contents-list">
    {(['mob', 'object', 'player', 'harvest'] as const).map((kind) => {
      const entries = contents.entries.filter((entry) => entry.kind === kind)
      if (!entries.length) return null
      return <section key={kind} aria-label={kind === 'mob' ? 'Mobs' : kind === 'object' ? 'Objects' : kind === 'harvest' ? 'Harvesting' : 'Players'}>
        <h3>{kind === 'mob' ? 'Mobs' : kind === 'object' ? 'Objects' : kind === 'harvest' ? 'Harvesting' : 'Players'}</h3>
        <ul>{entries.map((entry) => <li key={entry.target}>
          <button type="button" className={`room-entity-name${kind === 'harvest' ? ' room-entity-harvest' : ''}`} aria-expanded={selected === entry.target}
            title={stripMudFormatting(entry.name)}
            style={kind === 'harvest' ? { fontSize: `clamp(0.7rem, calc((100cqi - 1.5rem) / ${Math.max(1, stripMudFormatting(entry.name).length)} * 1.6), 0.9rem)` } : undefined}
            onClick={() => setSelected(selected === entry.target ? null : entry.target)} dangerouslySetInnerHTML={{ __html: renderMudHtml(entry.name) }} />
          {selected === entry.target ? <div className="room-entity-actions" aria-label={`Actions for ${stripMudFormatting(entry.name)}`}>
            {roomEntityActions(entry).map((action) => <button type="button" key={action.command} onClick={() => { onAction(entry.kind === 'harvest' ? 'harvest' : `${action.command} ${entry.target}`); setSelected(null) }}>{action.label}</button>)}
          </div> : null}
        </li>)}</ul>
      </section>
    })}
  </div>
}

// Application data also keeps intermediaries alive when they do not count
// WebSocket control frames as activity. Never send a command to the MUD.
function startBrowserHeartbeat(socket: WebSocket) {
  const sendHeartbeat = () => {
    if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: 'heartbeat' }))
  }
  const onVisible = () => { if (document.visibilityState === 'visible') sendHeartbeat() }
  const timer = window.setInterval(sendHeartbeat, 25_000)
  window.addEventListener('focus', sendHeartbeat)
  window.addEventListener('pageshow', sendHeartbeat)
  document.addEventListener('visibilitychange', onVisible)
  sendHeartbeat()
  return () => {
    window.clearInterval(timer)
    window.removeEventListener('focus', sendHeartbeat)
    window.removeEventListener('pageshow', sendHeartbeat)
    document.removeEventListener('visibilitychange', onVisible)
  }
}

function KrynnAmmoStatus({ value }: { value: MudValue | undefined }) {
  if (value === undefined) return null
  const status = normalizeQuestValue(value)
  if (!isMudRecord(status) || status.ranged !== true) return null
  let text: string
  if (status.pouch === false) text = 'Ammo: no ammo pouch equipped.'
  else if (typeof status.quantity !== 'number' || !Number.isSafeInteger(status.quantity) || status.quantity < 0) return null
  else {
    const name = typeof status.name === 'string' ? status.name : ''
    text = `${status.fallback === true ? 'Fallback ammo' : status.preferred === true ? 'Preferred ammo' : 'Ammo'}: ${name ? `${name} — ` : ''}${status.unlimited === true ? 'unlimited' : `${status.quantity.toLocaleString()} remaining`}`
  }
  return <p className="krynn-ammo-status" role="status" dangerouslySetInnerHTML={{ __html: renderMudHtml(text) }} />
}

type RoomQuest = { eligible: boolean; unavailableReason?: string; id: number; name: string; description: string; info: string; giver: string; minLevel?: number; maxLevel?: number; time?: number }
type RoomQuests = { room: number; quests: RoomQuest[] }

function parseRoomQuests(value: MudValue | undefined): RoomQuests | null {
  if (value === undefined) return null
  const parsed = normalizeQuestValue(value)
  if (!isMudRecord(parsed) || !Number.isInteger(parsed.room) || !Array.isArray(parsed.quests)) return null
  const quests = parsed.quests.flatMap((quest): RoomQuest[] => {
    if (!isMudRecord(quest) || typeof quest.id !== 'number' || !Number.isSafeInteger(quest.id) || quest.id < 0 || typeof quest.name !== 'string') return []
    return [{ eligible: quest.eligible === undefined || quest.eligible === true,
      unavailableReason: typeof quest.unavailableReason === 'string' ? quest.unavailableReason : undefined,
      id: quest.id, name: quest.name, description: typeof quest.description === 'string' ? quest.description : '',
      info: typeof quest.info === 'string' ? quest.info : '', giver: typeof quest.giver === 'string' ? quest.giver : '',
      minLevel: typeof quest.minLevel === 'number' ? quest.minLevel : undefined,
      maxLevel: typeof quest.maxLevel === 'number' ? quest.maxLevel : undefined,
      time: typeof quest.time === 'number' ? quest.time : undefined }]
  })
  return { room: parsed.room as number, quests }
}

function RoomQuestNotice({ value, currentRoom, connected, onJoin, modalEnabled = true, onOutput }: {
  value: MudValue | undefined; currentRoom: number | undefined; connected: boolean; onJoin: (command: string) => void; modalEnabled?: boolean; onOutput?: (text: string) => void
}) {
  const [openedRoom, setOpenedRoom] = useState<number | null>(null)
  const available = parseRoomQuests(value)
  const visible = connected && available !== null && available.room === currentRoom && available.quests.length > 0
  if (openedRoom !== null && (!visible || !modalEnabled || openedRoom !== currentRoom)) setOpenedRoom(null)
  if (!visible || !available) return null
  return (
    <aside className="room-quest-notice" aria-label="Quests in this room">
      <div role="status"><strong>Quests in this room</strong><span>{available.quests.length} unfinished {available.quests.length === 1 ? 'quest' : 'quests'}</span></div>
      <button type="button" aria-haspopup={modalEnabled ? 'dialog' : undefined} onClick={() => { if (modalEnabled) setOpenedRoom(available.room); else onOutput?.(formatAvailableQuestsOutput(available)) }}>View quests</button>
      {modalEnabled && openedRoom === available.room ? <WebOutputModal title="Quests in this room" titleId="room-quests-title" closeLabel="Close available quests" onClose={() => setOpenedRoom(null)}>
        <p>Review unfinished quests and their requirements below.</p>
        <div className="room-quest-list">
          {available.quests.map((quest) => <section className="room-quest-card" key={quest.id}>
            <h3 dangerouslySetInnerHTML={{ __html: renderMudHtml(quest.name) }} />
            <p className="room-quest-giver">Offered by <span dangerouslySetInnerHTML={{ __html: renderMudHtml(quest.giver) }} /></p>
            {quest.description ? <div>{renderWebTextBlocks(quest.description)}</div> : null}
            <p className="room-quest-giver">{quest.minLevel !== undefined && quest.maxLevel !== undefined ? `Levels ${quest.minLevel}–${quest.maxLevel} · ` : ''}{quest.time !== undefined && quest.time > 0 ? `Time limit: ${quest.time} turns` : 'No time limit'}</p>
            {!quest.eligible ? <div className="room-quest-unavailable">{renderWebTextBlocks(quest.unavailableReason || 'You cannot take this quest right now.')}</div> : null}
            <button type="button" disabled={!quest.eligible} onClick={() => { if (!quest.eligible) return; onJoin(`quest webjoin ${available.room} ${quest.id}`); setOpenedRoom(null) }}>Join quest</button>
          </section>)}
        </div>
      </WebOutputModal> : null}
    </aside>
  )
}

type DialogueQuestCheck = { skill: string; roll: number; modifier: number; total: number; dc: number; success: boolean }

function parseDialogueQuestCheck(value: MudValue | undefined): DialogueQuestCheck | undefined {
  if (!isMudRecord(value) || typeof value.skill !== 'string' || typeof value.success !== 'boolean') return undefined
  if (![value.roll, value.modifier, value.total, value.dc].every((number) => typeof number === 'number' && Number.isFinite(number))) return undefined
  return { skill: value.skill, roll: value.roll as number, modifier: value.modifier as number,
    total: value.total as number, dc: value.dc as number, success: value.success }
}

function DialogueQuestCheckSummary({ check }: { check?: DialogueQuestCheck }) {
  if (!check) return null
  return <section className="quest-dialogue-check" aria-label="Dialogue skill check">
    <h3>Dialogue check: <span className={check.success ? 'dialogue-check-success' : 'dialogue-check-failure'}>{check.success ? 'Success' : 'Failed'}</span></h3>
    <dl className="quest-details-facts">
      <dt>Skill</dt><dd>{check.skill}</dd>
      <dt>Roll</dt><dd>{check.roll} {check.modifier < 0 ? '−' : '+'} {Math.abs(check.modifier)} = {check.total}</dd>
      <dt>DC</dt><dd>{check.dc}</dd>
    </dl>
  </section>
}

type QuestAcceptance = { id: string; name: string; body: string; time?: number; commands: string[]; dialogueCheck?: DialogueQuestCheck }
type QuestNotification = { kind: 'accepted'; quest: QuestAcceptance } | { kind: 'complete'; quest: QuestCompletion }

function parseQuestAcceptance(value: MudValue | undefined): QuestAcceptance | null {
  if (value === undefined) return null
  const parsed = normalizeQuestValue(value)
  if (!isMudRecord(parsed) || typeof parsed.id !== 'string' || typeof parsed.name !== 'string' || typeof parsed.body !== 'string') return null
  return { id: parsed.id, name: parsed.name, body: parsed.body, dialogueCheck: parseDialogueQuestCheck(parsed.dialogueCheck),
    time: typeof parsed.time === 'number' && Number.isFinite(parsed.time) ? parsed.time : undefined,
    commands: Array.isArray(parsed.commands) ? parsed.commands.filter((command): command is string => typeof command === 'string') : [] }
}

function QuestAcceptanceModal({ acceptance, onClose }: { acceptance: QuestAcceptance; onClose: () => void }) {
  return (
    <WebOutputModal title={acceptance.dialogueCheck ? 'Dialogue quest result' : 'Quest accepted!'} titleId="quest-acceptance-title" closeLabel="Close quest acceptance" onClose={onClose}>
      <h3 dangerouslySetInnerHTML={{ __html: renderMudHtml(acceptance.name) }} />
      <DialogueQuestCheckSummary check={acceptance.dialogueCheck} />
      <article className="help-details-body">
        {renderWebTextBlocks(acceptance.body)}
      </article>
      {acceptance.time !== undefined ? <p>{acceptance.time > 0 ? `Time limit: ${acceptance.time} turns` : 'No time limit'}</p> : null}
      {acceptance.commands.length ? <p>Dialogue commands: <strong>{acceptance.commands.join(', ')}</strong></p> : null}
    </WebOutputModal>
  )
}

type QuestCompletion = { id: string; name: string; body: string; rewards: Record<string, string | number>; dialogueCheck?: DialogueQuestCheck }

function parseQuestCompletion(value: MudValue | undefined): QuestCompletion | null {
  if (value === undefined) return null
  const parsed = normalizeQuestValue(value)
  if (!isMudRecord(parsed) || typeof parsed.id !== 'string' || typeof parsed.name !== 'string' || typeof parsed.body !== 'string' || !isMudRecord(parsed.rewards)) return null
  const rewards = Object.fromEntries(Object.entries(parsed.rewards).filter((entry): entry is [string, string | number] =>
    typeof entry[1] === 'string' || (typeof entry[1] === 'number' && Number.isFinite(entry[1]))))
  return { id: parsed.id, name: parsed.name, body: parsed.body, rewards, dialogueCheck: parseDialogueQuestCheck(parsed.dialogueCheck) }
}

function QuestCompletionModal({ completion, onClose }: { completion: QuestCompletion; onClose: () => void }) {
  return (
    <WebOutputModal title="Quest complete!" titleId="quest-completion-title" closeLabel="Close quest completion" onClose={onClose}>
      <h3 dangerouslySetInnerHTML={{ __html: renderMudHtml(completion.name) }} />
      <DialogueQuestCheckSummary check={completion.dialogueCheck} />
      <article className="help-details-body">
        {renderWebTextBlocks(completion.body)}
      </article>
      <section aria-labelledby="quest-completion-rewards">
        <h3 id="quest-completion-rewards">Rewards received</h3>
        <dl className="quest-details-facts">
          {Object.entries(completion.rewards).map(([label, value]) => (
            <Fragment key={label}><dt>{label}</dt><dd dangerouslySetInnerHTML={{ __html: renderMudHtml(typeof value === 'number' ? value.toLocaleString() : value) }} /></Fragment>
          ))}
        </dl>
      </section>
    </WebOutputModal>
  )
}

function formatTextWindowOutput(info: HelpInfo, kind: string): string {
  return `${kind}${info.topic ? `: ${info.topic}` : ''}\n\n${info.body || info.fields?.map((field) => `${field.section} — ${field.label}: ${field.value}`).join('\n') || ''}${info.truncated ? '\n[Response shortened to the display limit.]' : ''}`
}

function formatQuestDetailsOutput(quest: QuestEntry): string {
  return [quest.name ?? 'Quest details', quest.description, quest.type ? `Quest type: ${quest.type}` : '',
    quest.progress ? `Progress: ${quest.progress.label}` : '', quest.targets ? `Targets: ${quest.targets}` : '',
    quest.timeRemaining !== undefined && quest.timeRemaining > 0 ? `Time remaining: ${quest.timeRemaining} turns` : '',
    quest.info, quest.dialogueCommands ? `Dialogue commands: ${quest.dialogueCommands}` : ''].filter(Boolean).join('\n\n')
}

function formatAvailableQuestsOutput(available: RoomQuests): string {
  return ['Quests in this room', ...available.quests.map((quest) => [quest.name, `Offered by: ${quest.giver}`,
    quest.description,
    quest.minLevel !== undefined && quest.maxLevel !== undefined ? `Levels ${quest.minLevel}–${quest.maxLevel}` : '',
    quest.time !== undefined && quest.time > 0 ? `Time limit: ${quest.time} turns` : 'No time limit',
    quest.eligible ? `To join: quest webjoin ${available.room} ${quest.id}` : `Cannot join: ${quest.unavailableReason || 'You cannot take this quest right now.'}`].filter(Boolean).join('\n\n'))].join('\n\n')
}

type InfoField = { section: string; label: string; value: string; loreTarget?: string }
type InfoPlayer = { name: string; role: string; staffTitle?: string; level?: number; race?: string; faction?: string; afk?: boolean; roleplay?: boolean }
type HelpReferences = { text: string; entries: { label: string; topic?: string }[] }
type HelpInfo = { seeAlso?: HelpReferences; id: string; topic: string; body: string; truncated: boolean; fields?: InfoField[]; players?: InfoPlayer[] }

function parseHelpInfo(value: MudValue | undefined): HelpInfo | null {
  if (value === undefined) return null
  const parsed = normalizeQuestValue(value)
  if (!isMudRecord(parsed) || typeof parsed.id !== 'string' || typeof parsed.body !== 'string') return null
  const fields = Array.isArray(parsed.fields) ? parsed.fields.filter((field): field is InfoField =>
    isMudRecord(field) && typeof field.section === 'string' && typeof field.label === 'string' && typeof field.value === 'string').map((field) => ({
      section: field.section, label: field.label, value: field.value,
      ...(typeof field.loreTarget === 'string' && /^}o[1-9][0-9]*$/.test(field.loreTarget) ? { loreTarget: field.loreTarget } : {}),
    })) : undefined
  const players = Array.isArray(parsed.players) ? parsed.players.flatMap((player): InfoPlayer[] => {
    if (!isMudRecord(player) || typeof player.name !== 'string' || typeof player.role !== 'string') return []
    return [{ name: player.name, role: player.role,
      ...(typeof player.staffTitle === 'string' ? { staffTitle: player.staffTitle } : {}),
      ...(typeof player.level === 'number' ? { level: player.level } : {}),
      ...(typeof player.race === 'string' ? { race: player.race } : {}),
      ...(typeof player.faction === 'string' ? { faction: player.faction } : {}),
      afk: player.afk === true, roleplay: player.roleplay === true }]
  }) : undefined
  const seeAlso = isMudRecord(parsed.seeAlso) && typeof parsed.seeAlso.text === 'string' && Array.isArray(parsed.seeAlso.entries)
    ? { text: parsed.seeAlso.text, entries: parsed.seeAlso.entries.flatMap((entry) => {
      if (!isMudRecord(entry) || typeof entry.label !== 'string') return []
      const topic = typeof entry.topic === 'string' && entry.topic.length > 0 && !/[\r\n;]/.test(entry.topic) ? entry.topic : undefined
      return [{ label: entry.label, topic }]
    }) } : undefined
  return { id: parsed.id, topic: typeof parsed.topic === 'string' ? parsed.topic.trim() : '', body: parsed.body, truncated: parsed.truncated === true, fields, players, seeAlso }
}

function reflowModalText(body: string): string {
  // Decode color tokens before trimming any indentation or whitespace.
  const clean = convertLuminariColorCodes(body.replace(/\t<\/?send\b[^>]*>/gi, '')).replace(/\r\n?/g, '\n')
  const lines = clean.split('\n').filter((line) => !/^[-=_+~]{5,}$/.test(line.replace(ANSI_ESCAPE_PATTERN, '').trim()))
  const plainLine = (line: string) => line.replace(ANSI_ESCAPE_PATTERN, '').trim()
  const isBlank = (line: string) => plainLine(line).length === 0
  // Keep indented command examples separate. Indented prose still reflows
  // normally, including legacy help files that indent every wrapped line.
  const formattedLines = new Set<number>()
  for (let start = 0; start < lines.length;) {
    if (isBlank(lines[start])) { start++; continue }
    let end = start
    while (end < lines.length && !isBlank(lines[end])) end++
    const block = lines.slice(start, end)
    const hasUsage = block.some((line) => /^(?:help\s+|clan\s+|(?:syntax|usage)\s*:)|<[a-z][^<>]*>/i.test(plainLine(line)))
    if (end - start > 1 && hasUsage && block.every((line) => /^[ \t]{2,}\S/.test(line.replace(ANSI_ESCAPE_PATTERN, '')))) {
      for (let index = start; index < end; index++) formattedLines.add(index)
    }
    start = end
  }
  // Keep list items separate, including the creator's "Ability: - bonus"
  // format. Wrapped continuation lines still flow with their own item.
  const startsListItem = (line: string) => /^(?:[-*•]\s+|\d+[.)]\s+|[^:]+:\s*-\s+)/.test(plainLine(line))
  // Legacy feat reports contain wrapped field values, not one prose block.
  const startsFeatField = (line: string) => /^(?:Feat|Type|Prerequisites|Description|Prerequisite For|Obtained by Races|Obtained by Class|Class Feat for)\s*:/i.test(plainLine(line))
  const isFeatHelp = lines.some((line) => /^Feat\s*:/i.test(plainLine(line)))
  // Generated spell/power reports are labelled fields too. Keep each field
  // on its own line while joining wrapped continuations within its value.
  const isSpellHelp = lines.some((line) => /^(?:Spell|Power)\s*:/i.test(plainLine(line)))
  const startsSpellField = (line: string) => /^(?:Spell|Power|School|Classes|Domains|Status|Targets|Recipients|Area|Touch|Augmentation|Description|Damage|Saves|Duration|Notes|Repeated hits|Periodic damage)\s*:/i.test(plainLine(line))
  const isHeading = (line: string) => /:\s*$/.test(plainLine(line))
  let abilityList = false
  let racialAbilities = false
  return lines.map((line, index) => {
    const plain = plainLine(line)
    if (/^>/.test(plain) || isHeading(line)) {
      abilityList = /^>?\s*(?:Class Abilities|Proficiencies)\s*:/i.test(plain)
      racialAbilities = /^>?\s*Racial Abilities\s*:/i.test(plain)
    } else if (/^(?:See also|Do you want|Would you like)\b/i.test(plain)) {
      abilityList = false
      racialAbilities = false
    }
    // Keep blank lines (including color resets on them) and only reflow the
    // source's single line breaks inside a paragraph.
    const trimmed = line.replace(/^[ \t]+|[ \t]+$/g, '')
    const text = racialAbilities ? trimmed.replace(/[ \t]+/g, ' ') : trimmed
    if (index === lines.length - 1) return text
    return text + (!formattedLines.has(index) && !isBlank(line) && !isBlank(lines[index + 1]) && !startsListItem(lines[index + 1]) && !(isFeatHelp && startsFeatField(lines[index + 1])) && !(isSpellHelp && startsSpellField(lines[index + 1])) && !isHeading(line) && !/^>/.test(plainLine(lines[index + 1])) && !abilityList ? ' ' : '\n')
  }).join('')
}

function renderCreationInfo(body: string): ReactNode {
  return <pre className="creation-info-text" dangerouslySetInnerHTML={{ __html: renderMudHtml(body) }} />
}

function renderWebTextBlocks(body: string): ReactNode[] {
  // One renderer preserves color state across every paragraph in this result.
  const renderer = new AnsiToHtml({ escapeXML: true })
  return [<span key="text" className="modal-flow-text" dangerouslySetInnerHTML={{ __html: renderer.toHtml(reflowModalText(body)) }} />]
}

function renderCommandText(body: string): ReactNode {
  return <pre className="web-command-text" dangerouslySetInnerHTML={{ __html: renderMudHtml(body) }} />
}

// Decorate known lore labels only after escaping/rendering the MUD text. Splitting
// out markup keeps color spans intact and never treats item text as HTML.
function renderLoreValue(value: string): string {
  const labels = /(^|[\s,])((?:Weight|Value|Cost\/day|Timer|Min level|Size|Material|Bound to|Can be worn on|Set char bits|Extra flags|Affections|Weapon Type|Enhancement Bonus|Todam|Avg Damage|Special Abilities|Values defined by weapon type|Damage|Threat|Crit\. Multi|Weapon Flags|Damage-Types|Range|Family|Handle Type|Head Type|Special (?:'|&apos;)identify(?:'|&apos;) tag|Unique identify text|Gear Spells|Spell|Level|Percent|Special Timer \d+)\s*:)/gi
  return renderMudHtml(value).split(/(<[^>]+>)/g).map((part, index) => index % 2 ? part
    : part.replace(labels, '$1<strong class="lore-inline-label">$2</strong>')).join('')
}

function StructuredInfo({ help, onLore, styleLore = false }: { help: HelpInfo; onLore?: (target: string) => void; styleLore?: boolean }) {
  const sections = [...new Set(help.fields?.map((field) => field.section) ?? [])]
  return <>
    {help.players ? <section aria-label="Visible players">
      <p>{help.players.length} visible {help.players.length === 1 ? 'player' : 'players'}</p>
      <ul className="web-who-list">{help.players.map((player, index) => <li key={index}>
        <strong className="web-who-name" dangerouslySetInnerHTML={{ __html: renderMudHtml(player.name) }} />
        <span className="web-who-details" dangerouslySetInnerHTML={{ __html: renderMudHtml([player.role, player.staffTitle, player.level !== undefined ? `Level ${player.level}` : '', player.race, player.faction, player.afk ? 'AFK' : '', player.roleplay ? 'RP' : ''].filter(Boolean).join(' · ')) }} />
      </li>)}</ul>
    </section> : null}
    <div className="web-info-sections">{sections.map((section) => help.players && section === 'Happy hour' ? <section key={section} className="web-who-happy-hour">
      <h3>{section}</h3>
      <dl>{help.fields?.filter((field) => field.section === section).map((field, index) => <div key={index}>
        <dt dangerouslySetInnerHTML={{ __html: renderMudHtml(field.label) }} />
        <dd dangerouslySetInnerHTML={{ __html: renderMudHtml(field.value) }} />
      </div>)}</dl>
    </section> : <section key={section} className={section === 'Description' ? 'web-info-description' : section === 'Item details' ? 'web-info-wide-section' : undefined}>
      <h3>{section}</h3><dl>{help.fields?.filter((field) => field.section === section).map((field, index) => <Fragment key={index}>
        <dt className={!field.label ? 'web-info-empty-label' : undefined} dangerouslySetInnerHTML={{ __html: renderMudHtml(field.label) }} />
        {onLore && field.loreTarget ? <dd className={!field.label ? 'web-info-prose' : undefined}><button type="button" className="help-reference-link loot-item-link"
            aria-haspopup="dialog" title="Attempt to lore this item" onClick={() => onLore(field.loreTarget!)}
            dangerouslySetInnerHTML={{ __html: renderMudHtml(field.value) }} /></dd>
          : <dd className={!field.label ? 'web-info-prose' : undefined} dangerouslySetInnerHTML={{ __html: (styleLore ? renderLoreValue(field.value) : renderMudHtml(field.value)) }} />}
      </Fragment>)}</dl>
    </section>)}</div>
    {help.body ? <details className="web-info-original" open={!help.fields?.length && !help.players?.length}><summary>Full command output</summary>{renderCommandText(help.body)}</details> : null}
  </>
}

function HelpReferenceLinks({ references, onNavigate }: { references: HelpReferences; onNavigate?: (topic: string) => void }) {
  return <section className="help-see-also" aria-label="See also">
    <strong>See also: </strong>
    {references.entries.map((entry, index) => <Fragment key={index}>
      {index > 0 ? ', ' : ''}
      {entry.topic && onNavigate ? <button type="button" className="help-reference-link" onClick={() => onNavigate(entry.topic!)}>{entry.label}</button> : <span>{entry.label}</span>}
    </Fragment>)}
  </section>
}

function renderLinkedHelpText(help: HelpInfo, onNavigate?: (topic: string) => void): ReactNode {
  const references = help.seeAlso
  const index = references?.text ? help.body.indexOf(references.text) : -1
  if (!references || index < 0) return renderWebTextBlocks(help.body)
  return <>
    {renderWebTextBlocks(help.body.slice(0, index))}
    <HelpReferenceLinks references={references} onNavigate={onNavigate} />
    {renderWebTextBlocks(help.body.slice(index + references.text.length))}
  </>
}

// Remove empty display lines while retaining color resets between visible lines.
function compactCommandText(body: string): string {
  const lines: string[] = []
  let pending = ''
  for (const line of body.replace(/\r\n?/g, '\n').split('\n')) {
    if (!stripMudFormatting(line).trim()) {
      pending += line
      continue
    }
    lines.push(pending + line)
    pending = ''
  }
  return lines.length ? lines.join('\n') + pending : ''
}

function commandModalTitle(help: HelpInfo, kind: string): string {
  const itemName = kind === 'Lore'
    ? help.fields?.find((field) => field.section === 'Item' && field.label === 'Name' && stripMudFormatting(field.value).trim())?.value
    : undefined
  const topic = stripMudFormatting(itemName ?? help.topic ?? '').trim()
  return topic && topic.toLowerCase() !== kind.toLowerCase() ? `${kind}: ${topic}` : kind
}

function HelpInfoModal({ help, onClose, onNavigate, onLore, kind = 'Help' }: { help: HelpInfo; onClose: () => void; onNavigate?: (topic: string) => void; onLore?: (target: string) => void; kind?: 'Help' | 'Lore' | 'Score' | 'Who' | 'Loot' }) {
  const compact = kind === 'Lore' || kind === 'Loot' || kind === 'Score'
  const displayInfo = compact ? {
    ...help,
    body: compactCommandText(help.body),
    fields: help.fields?.filter((field) => stripMudFormatting(field.value).trim()).map((field) => ({
      ...field, value: compactCommandText(field.value),
    })),
  } : help
  return (
    <WebOutputModal title={commandModalTitle(help, kind)} titleId={`${kind.toLowerCase()}-details-title`}
      closeLabel={`Close ${kind.toLowerCase()}`} className={`help-details-modal${kind !== 'Help' ? ' command-details-modal' : ''}${compact ? ` compact-command-modal ${kind.toLowerCase()}-details-modal` : ''}`} onClose={onClose}>
      <article className="help-details-body">
        {displayInfo.fields?.length || displayInfo.players ? <StructuredInfo help={displayInfo} styleLore={kind === 'Lore'} onLore={kind === 'Loot' ? onLore : undefined} /> : kind === 'Help' ? renderLinkedHelpText(help, onNavigate) : renderCommandText(displayInfo.body)}
        {kind === 'Help' && (help.fields?.length || help.players) && help.seeAlso ? <HelpReferenceLinks references={help.seeAlso} onNavigate={onNavigate} /> : null}
      </article>
      {help.truncated ? <p className="quest-empty">This {kind.toLowerCase()} response exceeded the display limit and was shortened.</p> : null}
    </WebOutputModal>
  )
}

function MudValuePanel({ value, emptyMessage }: MudValuePanelProps) {
  if (value === undefined || value === null) {
    return <EmptyTabMessage message={emptyMessage} />
  }

  const text = formatMudValueAsText(value)
  return <div className="tab-inline-output">{text || emptyMessage}</div>
}

function formatMudValueAsText(value: MudValue): string {
  if (value === null || value === undefined) {
    return ''
  }

  if (typeof value === 'string') {
    return value
  }

  if (typeof value === 'number') {
    return formatNumber(value) ?? String(value)
  }

  if (typeof value === 'boolean') {
    return value ? 'Yes' : 'No'
  }

  if (Array.isArray(value)) {
    return value.map((item) => formatMudValueAsText(item)).filter(Boolean).join(', ')
  }

  const entries = Object.entries(value)
    .map(([key, val]) => {
      const formattedValue = formatMudValueAsText(val)
      return formattedValue ? `${formatMudLabel(key)}: ${formattedValue}` : null
    })
    .filter(Boolean)

  return entries.join(' | ')
}

function parseGroupMembers(value: MudValue): GroupMember[] {
  const entries = asCollection(value)

  return entries
    .flatMap((entry) => {
      if (!isMudRecord(entry)) {
        return []
      }

      const name = asOptionalText(
        readAnyKey(entry, ['name', 'NAME', 'member_name', 'MEMBER_NAME', 'character_name', 'CHARACTER_NAME']),
      )
      const level = asOptionalText(readAnyKey(entry, ['level', 'LEVEL']))
      const health = asOptionalText(readAnyKey(entry, ['health', 'HEALTH']))
      const healthMax = asOptionalText(readAnyKey(entry, ['health_max', 'HEALTH_MAX', 'max_health', 'MAX_HEALTH']))
      const move = asOptionalText(readAnyKey(entry, ['move', 'MOVE', 'movement', 'MOVEMENT']))
      const moveMax = asOptionalText(readAnyKey(entry, ['move_max', 'MOVE_MAX', 'movement_max', 'MOVEMENT_MAX']))
      const experienceTnl = asOptionalText(readAnyKey(entry, ['experience_tnl', 'EXPERIENCE_TNL']))
      const experienceMax = asOptionalText(readAnyKey(entry, ['experience_max', 'EXPERIENCE_MAX']))
      const petXpTnl = asOptionalText(readAnyKey(entry, ['pet_xp_tnl', 'PET_XP_TNL']))
      const petXpMax = asOptionalText(readAnyKey(entry, ['pet_xp_max', 'PET_XP_MAX']))
      const petXp = asOptionalText(readAnyKey(entry, ['pet_xp', 'PET_XP']))
      const petXpBanking = asOptionalBoolean(readAnyKey(entry, ['pet_xp_banking', 'PET_XP_BANKING'])) ?? false
      const trainingXpTnl = asOptionalText(readAnyKey(entry, ['training_xp_tnl', 'TRAINING_XP_TNL']))
      const trainingXpMax = asOptionalText(readAnyKey(entry, ['training_xp_max', 'TRAINING_XP_MAX']))
      const trainingRank = asOptionalText(readAnyKey(entry, ['training_rank', 'TRAINING_RANK']))
      const trainingRankMax = asOptionalText(readAnyKey(entry, ['training_rank_max', 'TRAINING_RANK_MAX']))
      const isLeader = asOptionalBoolean(readAnyKey(entry, ['is_leader', 'IS_LEADER', 'leader', 'LEADER'])) ?? false
      const statusText = asOptionalText(readAnyKey(entry, ['status', 'STATUS', 'position', 'POSITION', 'state', 'STATE']))
      const rawText = asOptionalText(readAnyKey(entry, ['raw', 'RAW', 'raw_text', 'RAW_TEXT']))
      const armorClass = asOptionalText(readAnyKey(entry, ['armor_class', 'ARMOR_CLASS', 'ac', 'AC']))
      const attacks = asOptionalText(readAnyKey(entry, ['number_of_attacks', 'NUMBER_OF_ATTACKS', 'attacks', 'ATTACKS']))
      const attackBonus = asOptionalText(readAnyKey(entry, ['attack_bonus', 'ATTACK_BONUS', 'hitroll', 'HITROLL']))
      const damageBonus = asOptionalText(readAnyKey(entry, ['damage_bonus', 'DAMAGE_BONUS', 'damroll', 'DAMROLL']))
      const combatStatsText = [
        armorClass ? `AC ${armorClass}` : undefined,
        attacks ? `${attacks} attacks` : undefined,
        attackBonus ? `Attack bonus ${attackBonus}` : undefined,
        damageBonus ? `Damage bonus ${damageBonus}` : undefined,
      ].filter((part): part is string => Boolean(part)).join(' | ') || undefined
      const unknownFieldsText = formatUnknownGroupFields(entry)
      const resources = [
        buildGroupResource('health', 'Health', health, healthMax),
        buildGroupResource('movement', 'Move', move, moveMax),
        buildGroupExperienceResource(experienceTnl, experienceMax),
        buildGroupPetExperienceResource(petXpTnl, petXpMax, petXp, petXpBanking),
        buildGroupTrainingResource(trainingXpTnl, trainingXpMax, trainingRank, trainingRankMax),
      ].filter((resource): resource is GroupResource => resource !== null)

      if (!name && !statusText && !rawText && resources.length === 0 && !unknownFieldsText) {
        return []
      }

      return [
        {
          nameText: name ?? 'Unknown',
          levelText: level ? `Level ${level}` : undefined,
          isNameMissing: !name,
          isLeader,
          leaderText: isLeader ? 'Leader' : undefined,
          statusText,
          combatStatsText,
          resources,
          rawText,
          unknownFieldsText,
        },
      ]
    })
}

function parseAffectEntries(value: MudValue): AffectEntry[] {
  if (value === undefined || value === null) {
    return []
  }

  if (typeof value === 'string') {
    return buildAffectEntriesFromText(value)
  }

  if (typeof value === 'number' || typeof value === 'boolean') {
    const text = formatMudValueAsText(value)
    return text ? [{ nameText: text, isNameMissing: false, detailLines: [], supplementaryLines: [] }] : []
  }

  if (Array.isArray(value)) {
    return value.flatMap<AffectEntry>((entry) => parseAffectEntries(entry))
  }

  if (isSingleAffectRecord(value)) {
    const affect = parseAffectRecord(value)
    return affect ? [affect] : []
  }

  return Object.entries(value).flatMap<AffectEntry>(([key, entry]) => parseAffectValueEntry(entry, key))
}

function parseAffectValueEntry(value: MudValue, fallbackName?: string): AffectEntry[] {
  if (value === undefined || value === null) {
    return []
  }

  if (typeof value === 'string') {
    return buildAffectEntriesFromText(value, fallbackName)
  }

  if (typeof value === 'number' || typeof value === 'boolean') {
    const text = formatMudValueAsText(value)
    const label = formatAffectFallbackName(fallbackName)
    if (!text) {
      return []
    }

    return [
      {
        nameText: label ?? text,
        isNameMissing: !label,
        detailLines: label ? [text] : [],
        supplementaryLines: [],
      },
    ]
  }

  if (Array.isArray(value)) {
    return value.flatMap<AffectEntry>((entry) => parseAffectValueEntry(entry, fallbackName))
  }

  if (!isMudRecord(value)) {
    return []
  }

  if (isSingleAffectRecord(value)) {
    const affect = parseAffectRecord(value, fallbackName)
    return affect ? [affect] : []
  }

  return Object.entries(value).flatMap<AffectEntry>(([key, entry]) => parseAffectValueEntry(entry, key))
}

function parseAffectRecord(record: Record<string, MudValue>, fallbackName?: string): AffectEntry | null {
  const name =
    asOptionalText(
      readAnyKey(record, ['name', 'NAME', 'affect', 'AFFECT', 'effect', 'EFFECT', 'spell', 'SPELL', 'type', 'TYPE']),
    ) ?? formatAffectFallbackName(fallbackName)
  const duration = asOptionalText(
    readAnyKey(record, ['duration', 'DURATION', 'remaining', 'REMAINING', 'time', 'TIME', 'timer', 'TIMER', 'ticks', 'TICKS']),
  )
  const modifier = asOptionalText(
    readAnyKey(record, ['modifier', 'MODIFIER', 'mod', 'MOD', 'amount', 'AMOUNT', 'value', 'VALUE']),
  )
  const location = asOptionalText(
    readAnyKey(record, ['location', 'LOCATION', 'apply', 'APPLY', 'stat', 'STAT', 'where', 'WHERE', 'target', 'TARGET']),
  )
  const bonusType = asOptionalText(
    readAnyKey(record, ['bonus_type', 'BONUS_TYPE', 'bonusType', 'BONUSTYPE', 'type_name', 'TYPE_NAME']),
  )
  const status = asOptionalText(readAnyKey(record, ['status', 'STATUS', 'state', 'STATE']))
  const rawText = asOptionalText(readAnyKey(record, ['raw', 'RAW', 'raw_text', 'RAW_TEXT', 'text', 'TEXT']))
  const detailText = formatAffectDetail(status, location, modifier, bonusType)
  const unknownFieldsText = formatUnknownAffectFields(record)

  if (!name && !duration && !detailText && !rawText && !unknownFieldsText) {
    return null
  }

  return {
    nameText: name ?? 'Unknown effect',
    isNameMissing: !name,
    durationText: duration,
    detailLines: detailText ? [detailText] : [],
    supplementaryLines: [rawText, unknownFieldsText ? `Other: ${unknownFieldsText}` : undefined].filter(
      (line): line is string => Boolean(line),
    ),
  }
}

function buildAffectEntriesFromText(value: string, fallbackName?: string): AffectEntry[] {
  const entries = splitAffectTextEntries(value)
  if (entries.length === 0) {
    return []
  }

  const fallbackLabel = formatAffectFallbackName(fallbackName)
  if (fallbackLabel && entries.length === 1) {
    return [
      {
        nameText: fallbackLabel,
        isNameMissing: false,
        detailLines: [entries[0]],
        supplementaryLines: [],
      },
    ]
  }

  return entries.map((entry) => ({
    nameText: entry,
    isNameMissing: false,
    detailLines: [],
    supplementaryLines: [],
  }))
}

function mergeAffectEntries(entries: AffectEntry[]) {
  const mergedEntries: AffectEntry[] = []
  const entriesByName = new Map<string, AffectEntry>()

  for (const entry of entries) {
    const groupingKey = entry.isNameMissing ? '' : entry.nameText.trim().toLowerCase()
    if (!groupingKey) {
      mergedEntries.push({
        ...entry,
        detailLines: [...entry.detailLines],
        supplementaryLines: [...entry.supplementaryLines],
      })
      continue
    }

    const existingEntry = entriesByName.get(groupingKey)
    if (!existingEntry) {
      const clonedEntry = {
        ...entry,
        detailLines: [...entry.detailLines],
        supplementaryLines: [...entry.supplementaryLines],
      }
      entriesByName.set(groupingKey, clonedEntry)
      mergedEntries.push(clonedEntry)
      continue
    }

    if (!existingEntry.durationText && entry.durationText) {
      existingEntry.durationText = entry.durationText
    } else if (
      existingEntry.durationText &&
      entry.durationText &&
      entry.durationText !== existingEntry.durationText
    ) {
      appendUniqueAffectLine(existingEntry.supplementaryLines, `Duration: ${entry.durationText}`)
    }

    for (const line of entry.detailLines) {
      appendUniqueAffectLine(existingEntry.detailLines, line)
    }

    for (const line of entry.supplementaryLines) {
      appendUniqueAffectLine(existingEntry.supplementaryLines, line)
    }
  }

  return mergedEntries
}

function appendUniqueAffectLine(lines: string[], line: string) {
  if (!lines.includes(line)) {
    lines.push(line)
  }
}

function splitAffectTextEntries(value: string) {
  const normalized = value.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim()
  if (!normalized) {
    return []
  }

  const primaryParts = normalized
    .split(/\n+|\s*\|\s*|\s*;\s*/)
    .map((entry) => entry.trim())
    .filter(Boolean)

  if (primaryParts.length > 1) {
    return primaryParts
  }

  const commaParts = normalized
    .split(/\s*,\s*/)
    .map((entry) => entry.trim())
    .filter(Boolean)

  return commaParts.length > 1 ? commaParts : [normalized]
}

function isSingleAffectRecord(record: Record<string, MudValue>) {
  return Object.keys(record).some((key) =>
    new Set([
      'name',
      'NAME',
      'affect',
      'AFFECT',
      'effect',
      'EFFECT',
      'spell',
      'SPELL',
      'type',
      'TYPE',
      'duration',
      'DURATION',
      'remaining',
      'REMAINING',
      'time',
      'TIME',
      'timer',
      'TIMER',
      'ticks',
      'TICKS',
      'modifier',
      'MODIFIER',
      'mod',
      'MOD',
      'amount',
      'AMOUNT',
      'value',
      'VALUE',
      'location',
      'LOCATION',
      'apply',
      'APPLY',
      'stat',
      'STAT',
      'where',
      'WHERE',
      'target',
      'TARGET',
      'status',
      'STATUS',
      'state',
      'STATE',
      'raw',
      'RAW',
      'raw_text',
      'RAW_TEXT',
      'text',
      'TEXT',
    ]).has(key),
  )
}

function formatAffectFallbackName(value?: string) {
  const normalized = value?.trim()
  if (!normalized || /^\d+$/.test(normalized) || /^affect[_-]?\d*$/i.test(normalized)) {
    return undefined
  }

  return formatMudLabel(normalized)
}

function buildHudBar({
  id,
  status,
  label,
  value,
  max,
  accentClass,
  widthValue,
}: {
  id: string
  status: ConnectionStatus
  label: string
  value?: number
  max?: number
  accentClass: string
  widthValue: string
}): BarConfig {
  const hasValue = Number.isFinite(value) && Number.isFinite(max) && (max as number) > 0
  const safeMax = hasValue ? (max as number) : 0
  const percentage = hasValue && safeMax > 0 ? Math.min(Math.max(((value as number) / safeMax) * 100, 0), 100) : 0
  const availabilityKind = getHudBarAvailabilityKind(status, hasValue)
  const valueText = hasValue ? `${formatNumber(value)} / ${formatNumber(max)}` : getHudBarFallbackText(availabilityKind)
  const ariaLabel = `${label} ${valueText}`

  return {
    id,
    label,
    valueText,
    percentage,
    ariaLabel,
    availabilityKind,
    accentClass,
    widthValue,
  }
}

function getHudBarAvailabilityKind(
  status: ConnectionStatus,
  hasValue: boolean,
): BarConfig['availabilityKind'] {
  if (status === 'error') {
    return 'error'
  }

  if (status === 'connected') {
    return hasValue ? 'present' : 'unavailable'
  }

  if (status === 'connecting') {
    return 'loading'
  }

  return 'offline'
}

function getHudBarFallbackText(kind: BarConfig['availabilityKind']) {
  switch (kind) {
    case 'error':
      return 'Error'
    case 'loading':
      return 'Loading'
    case 'offline':
      return 'Offline'
    case 'unavailable':
      return 'Waiting'
    case 'present':
      return 'Waiting'
    default:
      return 'Waiting'
  }
}

function buildGroupResource(
  id: GroupResource['id'],
  label: string,
  value?: string,
  max?: string,
): GroupResource | null {
  if (!value && !max) {
    return null
  }

  const numericValue = parseNumericMudText(value)
  const numericMax = parseNumericMudText(max)
  const percentage =
    numericValue !== undefined && numericMax !== undefined && numericMax > 0
      ? Math.min(Math.max((numericValue / numericMax) * 100, 0), 100)
      : 0

  return {
    id,
    label,
    valueText: value && max ? `${value}/${max}` : value || max || 'Unknown',
    percentage,
    availabilityKind: value && max ? 'present' : 'empty',
  }
}

function buildGroupExperienceResource(tnl?: string, max?: string): GroupResource | null {
  const remaining = parseNumericMudText(tnl)
  const total = parseNumericMudText(max)
  if (remaining === undefined || total === undefined || total <= 0) {
    return null
  }

  const progress = Math.min(Math.max(((total - remaining) / total) * 100, 0), 100)
  return {
    id: 'experience',
    label: 'Experience',
    valueText: `${tnl} TNL`,
    percentage: progress,
    availabilityKind: 'present',
  }
}

function buildGroupPetExperienceResource(tnl?: string, max?: string, xp?: string, banking = false): GroupResource | null {
  const banked = parseNumericMudText(xp)
  const total = parseNumericMudText(max)
  if (banking && banked !== undefined && total !== undefined && total > 0) {
    return {
      id: 'pet-xp',
      label: 'Pet XP',
      valueText: `${banked.toLocaleString()} banked / ${total.toLocaleString()} next level`,
      percentage: Math.min(Math.max((banked / total) * 100, 0), 100),
      availabilityKind: 'present',
    }
  }
  const progress = buildGroupTnlProgress(tnl, max)
  if (!progress) {
    return null
  }
  return {
    id: 'pet-xp',
    label: 'Pet XP',
    valueText: `${tnl} TNL`,
    percentage: progress.percentage,
    availabilityKind: 'present',
  }
}

function buildGroupTrainingResource(tnl?: string, max?: string, rank?: string, rankMax?: string): GroupResource | null {
  const progress = buildGroupTnlProgress(tnl, max)
  if (!progress) {
    return null
  }
  const currentRank = parseNumericMudText(rank)
  const maximumRank = parseNumericMudText(rankMax)
  const rankLabel = currentRank !== undefined && maximumRank !== undefined
    ? `Rank ${currentRank}/${maximumRank} · `
    : ''
  return {
    id: 'training',
    label: 'Training',
    valueText: `${rankLabel}${tnl} TNL`,
    percentage: progress.percentage,
    availabilityKind: 'present',
  }
}

function buildGroupTnlProgress(tnl?: string, max?: string) {
  const remaining = parseNumericMudText(tnl)
  const total = parseNumericMudText(max)
  if (remaining === undefined || total === undefined || total <= 0) {
    return null
  }
  return { percentage: Math.min(Math.max(((total - remaining) / total) * 100, 0), 100) }
}

function formatUnknownGroupFields(record: Record<string, MudValue>) {
  const ignoredKeys = new Set([
    'name',
    'NAME',
    'member_name',
    'MEMBER_NAME',
    'character_name',
    'CHARACTER_NAME',
    'health',
    'HEALTH',
    'health_max',
    'HEALTH_MAX',
    'max_health',
    'MAX_HEALTH',
    'move',
    'MOVE',
    'movement',
    'MOVEMENT',
    'move_max',
    'MOVE_MAX',
    'movement_max',
    'MOVEMENT_MAX',
    'experience_tnl',
    'EXPERIENCE_TNL',
    'experience_max',
    'EXPERIENCE_MAX',
    'pet_xp_tnl',
    'PET_XP_TNL',
    'pet_xp_max',
    'PET_XP_MAX',
    'pet_xp',
    'PET_XP',
    'pet_xp_banking',
    'PET_XP_BANKING',
    'training_xp_tnl',
    'TRAINING_XP_TNL',
    'training_xp_max',
    'TRAINING_XP_MAX',
    'training_rank',
    'TRAINING_RANK',
    'training_rank_max',
    'TRAINING_RANK_MAX',
    'is_leader',
    'IS_LEADER',
    'leader',
    'LEADER',
    'status',
    'STATUS',
    'position',
    'POSITION',
    'state',
    'STATE',
    'armor_class',
    'ARMOR_CLASS',
    'ac',
    'AC',
    'number_of_attacks',
    'NUMBER_OF_ATTACKS',
    'attacks',
    'ATTACKS',
    'attack_bonus',
    'ATTACK_BONUS',
    'hitroll',
    'HITROLL',
    'damage_bonus',
    'DAMAGE_BONUS',
    'damroll',
    'DAMROLL',
    'raw',
    'RAW',
    'raw_text',
    'RAW_TEXT',
  ])

  const entries = Object.entries(record)
    .map(([key, entryValue]) => {
      if (ignoredKeys.has(key)) {
        return null
      }

      const formattedValue = formatMudValueAsText(entryValue)
      return formattedValue ? `${formatMudLabel(key)}: ${formattedValue}` : null
    })
    .filter((entry): entry is string => Boolean(entry))

  return entries.length > 0 ? entries.join(' | ') : undefined
}

function formatAffectDetail(status?: string, location?: string, modifier?: string, bonusType?: string) {
  const locationText =
    location && modifier
      ? `${location}: ${modifier}`
      : location || modifier

  const bonusTypeText = bonusType ? `(${bonusType})` : undefined

  const detailParts = [status, locationText, bonusTypeText].filter((part): part is string => Boolean(part))
  return detailParts.length > 0 ? detailParts.join(' · ') : undefined
}

function formatUnknownAffectFields(record: Record<string, MudValue>) {
  const ignoredKeys = new Set([
    'name',
    'NAME',
    'affect',
    'AFFECT',
    'effect',
    'EFFECT',
    'spell',
    'SPELL',
    'type',
    'TYPE',
    'duration',
    'DURATION',
    'remaining',
    'REMAINING',
    'time',
    'TIME',
    'timer',
    'TIMER',
    'ticks',
    'TICKS',
    'modifier',
    'MODIFIER',
    'mod',
    'MOD',
    'amount',
    'AMOUNT',
    'value',
    'VALUE',
    'location',
    'LOCATION',
    'apply',
    'APPLY',
    'stat',
    'STAT',
    'where',
    'WHERE',
    'target',
    'TARGET',
    'bonus_type',
    'BONUS_TYPE',
    'bonusType',
    'BONUSTYPE',
    'type_name',
    'TYPE_NAME',
    'status',
    'STATUS',
    'state',
    'STATE',
    'raw',
    'RAW',
    'raw_text',
    'RAW_TEXT',
    'text',
    'TEXT',
  ])

  const entries = Object.entries(record)
    .map(([key, entryValue]) => {
      if (ignoredKeys.has(key)) {
        return null
      }

      const formattedValue = formatMudValueAsText(entryValue)
      return formattedValue ? `${formatMudLabel(key)}: ${formattedValue}` : null
    })
    .filter((entry): entry is string => Boolean(entry))

  return entries.length > 0 ? entries.join(' | ') : undefined
}

function renderQuestNode(value: MudValue, onSelect?: (quest: QuestEntry) => void, modalEnabled = true): ReactNode {
  if (value === null || value === undefined) {
    return <span className="quest-empty">No quest data reported yet.</span>
  }

  const compactQuests = parseQuestEntries(value)
  if (compactQuests.length > 0) {
    return (
      <div className="quest-compact-list">
        {compactQuests.map((quest, index) => (
          <div className="quest-compact-item" key={`${quest.name ?? 'quest'}-${index}`}>
            {quest.name ? (onSelect ? (
              <button type="button" className="quest-compact-name quest-name-button" onClick={() => onSelect(quest)} aria-haspopup={modalEnabled ? 'dialog' : undefined} dangerouslySetInnerHTML={{ __html: renderMudHtml(quest.name) }} />
            ) : <div className="quest-compact-name" dangerouslySetInnerHTML={{ __html: renderMudHtml(quest.name) }} />) : null}
            {quest.type ? (
              <div className="quest-compact-type">
                <span dangerouslySetInnerHTML={{ __html: renderMudHtml(quest.type) }} />
                {quest.progress ? <span>: {quest.progress.label}</span> : null}
              </div>
            ) : quest.progress ? (
              <div className="quest-compact-type">Progress: {quest.progress.label}</div>
            ) : null}
            {quest.progress ? (
              <div
                className="quest-progress-bar"
                role="progressbar"
                aria-label={`Quest progress ${quest.progress.label}`}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(quest.progress.percentage)}
              >
                <div className="quest-progress-bar-fill" style={{ width: `${quest.progress.percentage}%` }} />
              </div>
            ) : null}
            {quest.targets ? (
              <div className="quest-compact-targets">
                <span className="quest-compact-target-label">Target: </span>
                <span dangerouslySetInnerHTML={{ __html: renderMudHtml(quest.targets) }} />
              </div>
            ) : null}
          </div>
        ))}
      </div>
    )
  }

  if (typeof value === 'string') {
    return <span dangerouslySetInnerHTML={{ __html: renderMudHtml(value) }} />
  }

  if (typeof value === 'number' || typeof value === 'boolean') {
    return <span>{formatMudValueAsText(value)}</span>
  }

  if (Array.isArray(value)) {
    if (value.length === 0) {
      return <span className="quest-empty">No entries.</span>
    }

    return (
      <ul className="quest-list">
        {value.map((item, index) => (
          <li key={index}>{renderQuestNode(item, onSelect)}</li>
        ))}
      </ul>
    )
  }

  const entries = Object.entries(value)
  if (entries.length === 0) {
    return <span className="quest-empty">No fields.</span>
  }

  return (
    <div className="quest-object">
      {entries.map(([key, entryValue]) => {
        const label = formatMudLabel(key)
        const isScalar =
          entryValue === null ||
          entryValue === undefined ||
          typeof entryValue === 'string' ||
          typeof entryValue === 'number' ||
          typeof entryValue === 'boolean'

        if (isScalar) {
          return (
            <div key={key} className="quest-row">
              <span className="quest-key">{label}</span>
              <span className="quest-value">{renderQuestNode(entryValue, onSelect)}</span>
            </div>
          )
        }

        return (
          <div key={key} className="quest-block">
            <div className="quest-block-title">{label}</div>
            <div>{renderQuestNode(entryValue, onSelect)}</div>
          </div>
        )
      })}
    </div>
  )
}

type QuestEntry = {
  id: string
  description?: string
  info?: string
  timeRemaining?: number
  dialogueCommands?: string
  name?: string
  type?: string
  progress?: QuestProgress
  targets?: string
}

type QuestProgress = {
  label: string
  percentage: number
}

function parseQuestEntries(value: MudValue): QuestEntry[] {
  const source = Array.isArray(value) ? value : isMudRecord(value) ? [value] : []

  return source.flatMap((entry, index) => {
    if (!isMudRecord(entry)) {
      return []
    }

    const name = asOptionalText(readAnyKey(entry, ['name', 'NAME']))
    const type = sanitizeQuestType(asOptionalText(readAnyKey(entry, ['type', 'TYPE'])))
    const progress = formatQuestProgress(readAnyKey(entry, ['progress', 'PROGRESS']))
    const targets = formatQuestTargets(readAnyKey(entry, ['targets', 'TARGETS']))

    if (!name && !type && !progress && !targets) {
      return []
    }

    return [
      {
        id: `${readAnyKey(entry, ['vnum', 'VNUM']) ?? name ?? index}:${readAnyKey(entry, ['slot', 'SLOT']) ?? index}`,
        description: asOptionalText(readAnyKey(entry, ['description', 'DESCRIPTION'])),
        info: asOptionalText(readAnyKey(entry, ['info', 'INFO'])),
        timeRemaining: Number(readAnyKey(entry, ['time_remaining', 'TIME_REMAINING'])) || undefined,
        dialogueCommands: formatQuestTargets(readAnyKey(entry, ['dialogue_commands', 'DIALOGUE_COMMANDS'])),
        name,
        type,
        progress,
        targets,
      },
    ]
  })
}

function formatQuestProgress(value: MudValue | undefined): QuestProgress | undefined {
  if (!isMudRecord(value)) {
    return undefined
  }

  const completed = String(readAnyKey(value, ['completed', 'COMPLETED']) ?? '')
  const required = String(readAnyKey(value, ['required', 'REQUIRED']) ?? '')
  if (!completed || !required) {
    return undefined
  }

  const completedCount = Number.parseInt(completed, 10)
  const requiredCount = Number.parseInt(required, 10)
  const percentage =
    Number.isFinite(completedCount) && Number.isFinite(requiredCount) && requiredCount > 0
      ? Math.max(0, Math.min((completedCount / requiredCount) * 100, 100))
      : 0

  return {
    label: `${completed}/${required}`,
    percentage,
  }
}

function formatQuestTargets(value: MudValue | undefined): string | undefined {
  const source = Array.isArray(value) ? value : value === undefined || value === null ? [] : [value]
  const names = source
    .map((target) => {
      if (isMudRecord(target)) {
        return asOptionalText(
          readAnyKey(target, ['name', 'NAME', 'short_description', 'SHORT_DESCRIPTION', 'description', 'DESCRIPTION', 'target', 'TARGET']),
        )
      }

      return asOptionalText(target)
    })
    .filter((entry): entry is string => Boolean(entry))

  if (names.length === 0) {
    return undefined
  }

  return names.join(', ')
}

function normalizeQuestValue(value: MudValue): MudValue {
  if (typeof value !== 'string') {
    return value
  }

  const trimmed = value.trim()
  if (!trimmed) {
    return value
  }

  const looksLikeJson =
    (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
    (trimmed.startsWith('[') && trimmed.endsWith(']'))

  if (!looksLikeJson) {
    return value
  }

  try {
    const parsed: unknown = JSON.parse(trimmed)
    if (isMudValue(parsed)) {
      return parsed
    }
  } catch {
    return value
  }

  return value
}

function isMudValue(value: unknown): value is MudValue {
  if (value === null || value === undefined) {
    return true
  }

  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return true
  }

  if (Array.isArray(value)) {
    return value.every((item) => isMudValue(item))
  }

  if (typeof value === 'object') {
    return Object.values(value).every((entry) => isMudValue(entry))
  }

  return false
}

function asCollection(value: MudValue): MudValue[] {
  if (Array.isArray(value)) {
    return value
  }

  if (isMudRecord(value)) {
    return Object.values(value)
  }

  return []
}

function isMudRecord(value: unknown): value is Record<string, MudValue> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readAnyKey(record: Record<string, MudValue>, keys: string[]): MudValue | undefined {
  for (const key of keys) {
    if (key in record) {
      return record[key]
    }
  }

  return undefined
}

function sanitizeQuestType(value: string | undefined) {
  if (!value) {
    return undefined
  }

  return value.replace(/\s*\(?comma separated values\)?/i, '').trim()
}

function asOptionalText(value: MudValue | undefined) {
  if (value === undefined || value === null) {
    return undefined
  }

  const formatted = formatMudValueAsText(value)
  return formatted || undefined
}

function asOptionalBoolean(value: MudValue | undefined): boolean | undefined {
  if (typeof value === 'boolean') {
    return value
  }

  if (typeof value === 'number') {
    return value !== 0
  }

  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase()
    if (normalized === '1' || normalized === 'true' || normalized === 'yes' || normalized === 'y') {
      return true
    }
    if (normalized === '0' || normalized === 'false' || normalized === 'no' || normalized === 'n') {
      return false
    }
  }

  return undefined
}

function parseNumericMudText(value?: string) {
  if (!value) {
    return undefined
  }

  const parsed = Number.parseFloat(value.replace(/,/g, '').trim())
  return Number.isFinite(parsed) ? parsed : undefined
}

function formatMudLabel(value: string) {
  return value
    .replace(/_/g, ' ')
    .replace(/([a-z\d])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .replace(/\b\w/g, (character) => character.toUpperCase())
}

function getWebSocketUrl() {
  if (import.meta.env.VITE_WS_URL) {
    return import.meta.env.VITE_WS_URL
  }

  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
  return `${protocol}//${window.location.host}/ws`
}

function getSettingsUrl() {
  return '/api/settings'
}

function parseServerMessage(data: unknown): ServerMessage | null {
  if (typeof data !== 'string') {
    return null
  }

  try {
    const parsed: unknown = JSON.parse(data)
    if (!parsed || typeof parsed !== 'object' || !('type' in parsed)) {
      return null
    }

    return parsed as ServerMessage
  } catch {
    return null
  }
}

function formatNumber(value: number | undefined) {
  return value === undefined ? undefined : new Intl.NumberFormat().format(value)
}

function formatAbilityScore(value: number | undefined) {
  if (value === undefined) return '—'

  const modifier = Math.trunc((value - 10) / 2)
  return `${formatNumber(value)} (${modifier >= 0 ? '+' : ''}${modifier})`
}

function formatInfoNumber(value: number | undefined) {
  return formatNumber(value) ?? '—'
}

function formatWeaponAmmo(
  type: string | undefined,
  current: number | undefined,
  max: number | undefined,
  weaponEquipped: number | undefined,
) {
  const normalizedType = type?.trim()

  if (weaponEquipped === 0) {
    return 'Nothing wielded'
  }

  if (weaponEquipped === 1 && !normalizedType && current === undefined && max === undefined) {
    return 'Does not use ammo'
  }

  if (!normalizedType && current === 0 && max === 0 && (weaponEquipped === 1 || weaponEquipped === undefined)) {
    return 'Does not use ammo'
  }

  if (!normalizedType && current === undefined && max === undefined) {
    return 'Nothing wielded'
  }

  return `${normalizedType ? formatMudLabel(normalizedType) : 'Unknown'} ${formatInfoNumber(current)}/${formatInfoNumber(max)}`
}

function formatActionEconomy(standard: number | undefined, move: number | undefined, quick: number | undefined) {
  if (standard === undefined && move === undefined && quick === undefined) {
    return '—'
  }

  const actions = [
    { label: 'Standard', available: standard !== 0 },
    { label: 'Move', available: move !== 0 },
    { label: 'Quick', available: quick !== 0 },
  ]

  return (
    <span className="action-economy-list">
      {actions.map((action, index) => (
        <span className="action-economy-item" key={action.label}>
          {index > 0 ? <span className="action-economy-separator"> · </span> : null}
          <span className={action.available ? undefined : 'action-economy-unavailable'}>{action.label}</span>
        </span>
      ))}
    </span>
  )
}

function formatSignedNumber(value: number | undefined) {
  if (value === undefined) {
    return '—'
  }

  if (value > 0) {
    return `+${value}`
  }

  return String(value)
}

function getExperienceProgress(mudState: MudState, isStarWarsConnection: boolean) {
  if (mudState.experienceMax === undefined) {
    return undefined
  }

  // Star Wars supplies EXPERIENCE_TNL as experience earned in the current
  // level (despite the inherited TNL variable name). Other MUDs use it as
  // experience remaining, so preserve their existing calculation.
  if (isStarWarsConnection) {
    return mudState.experienceTnl ?? mudState.experience
  }

  if (mudState.experienceTnl === undefined) {
    return mudState.experience
  }

  return Math.max(mudState.experienceMax - mudState.experienceTnl, 0)
}

function hasCompleteCombatGaugeData(value?: number, max?: number) {
  return Number.isFinite(value) && Number.isFinite(max) && (value as number) > 0 && (max as number) > 0
}

function buildAsciiMapOutput(minimap?: string) {
  return minimap && minimap.length > 0 ? minimap : 'Waiting for MINIMAP MSDP data.'
}

type GraphicMapRoomCell = {
  key: string
  title: string
  kind: 'room'
  color: string
  isCurrent: boolean
  markers: Array<{
    id: string
    icon: string
    label: string
    className?: string
  }>
}

type GraphicMapConnectorCell = {
  key: string
  title: string
  kind: 'connector'
  color: string
  orientation: 'horizontal' | 'vertical' | 'diagonal-ascending' | 'diagonal-descending' | 'diagonal-cross'
}

type GraphicMapEmptyCell = {
  key: string
  title: string
  kind: 'empty'
  color?: undefined
}

type GraphicMapCell = GraphicMapRoomCell | GraphicMapConnectorCell | GraphicMapEmptyCell

type BuiltGraphicMap = {
  width: number
  height: number
  cells: GraphicMapCell[]
}

const GRAPHIC_MAP_SECTOR_COLORS: Record<number, string> = {
  0: '#6b7280',
  1: '#bfbfbf',
  2: '#84cc16',
  3: '#166534',
  4: '#a16207',
  5: '#940000',
  6: '#6992e2',
  7: '#0950dc',
  8: '#ffffff',
  9: '#090fb3',
  10: '#dc2626',
  11: '#feb44d',
  12: '#feb44d',
  13: '#feb44d',
  14: '#dee137',
  15: '#155e75',
  16: '#9544ca',
  17: '#610000',
  18: '#390080',
  19: '#a05713',
  20: '#9e9e9e',
  21: '#575757',
  22: '#4f5dc4',
  23: '#475569',
  24: '#dc2626',
  25: '#ac2f2f',
  26: '#b91c1c',
  27: '#d2b48c',
  28: '#a3a3a3',
  29: '#545454',
  30: '#2b7a00',
  31: '#c5e0e7',
  32: '#65a30d',
  33: '#fee9b4',
  34: '#991b1b',
  35: '#52525b',
  36: '#0891b2',
}

const GRAPHIC_MAP_DEFAULT_TILE_COLOR = '#111827'
const GRAPHIC_MAP_MARKER_ICONS: Record<string, { icon: string; label: string; className?: string }> = {
  u: { icon: '↑', label: 'Up exit' },
  d: { icon: '↓', label: 'Down exit' },
  i: { icon: '🚪↘', label: 'Inside exit', className: 'graphic-map-marker-entrance' },
  o: { icon: '🚪↗', label: 'Outside exit', className: 'graphic-map-marker-entrance' },
}

function buildGraphicMap(graphicMap?: GraphicMapData, minimap?: string, rotate180 = false): BuiltGraphicMap | null {
  if (!graphicMap?.rooms?.length) {
    return null
  }

  const validRooms = graphicMap.rooms.filter(isGraphicMapRoomWithCoordinates)
  if (validRooms.length === 0) {
    return null
  }

  const radius = clampGraphicMapRadius(graphicMap.radius)
  const boundedRooms = validRooms
    .filter((room) => Math.abs(room.x) <= radius && Math.abs(room.y) <= radius)
    .map((room) =>
      rotate180
        ? {
            ...room,
            x: -room.x,
            y: -room.y,
          }
        : room,
    )
  if (boundedRooms.length === 0) {
    return null
  }

  const roomGridSize = radius * 2 + 1
  const width = roomGridSize * 2 - 1
  const height = roomGridSize * 2 - 1
  const roomsByPosition = new Map<string, GraphicMapRoom>()

  for (const room of boundedRooms) {
    roomsByPosition.set(`${room.x},${room.y}`, room)
  }

  const connectionMap = inferGraphicMapConnections(boundedRooms, minimap)

  const cells: GraphicMapCell[] = []

  for (let gridY = 0; gridY < height; gridY += 1) {
    for (let gridX = 0; gridX < width; gridX += 1) {
      const key = `${gridX},${gridY}`
      const lookupGridX = rotate180 ? width - 1 - gridX : gridX
      const roomX = Math.floor(lookupGridX / 2) - radius
      const roomY = Math.floor(gridY / 2) - radius
      const isRoomColumn = lookupGridX % 2 === 0
      const isRoomRow = gridY % 2 === 0

      if (isRoomColumn && isRoomRow) {
        const room = roomsByPosition.get(`${roomX},${roomY}`)
        if (!room) {
          cells.push({ key, kind: 'empty', title: 'Unmapped room' })
          continue
        }

        const sector = room.s
        cells.push({
          key,
          kind: 'room',
          color: sector === undefined ? GRAPHIC_MAP_DEFAULT_TILE_COLOR : getGraphicMapSectorColor(sector, room.i === 1),
          isCurrent: roomX === 0 && roomY === 0,
          markers: getGraphicMapMarkers(room.sp),
          title: `Room ${room.v ?? 'unknown'} · sector ${sector ?? 'unknown'}${room.i === 1 ? ' · indoors' : ''}`,
        })
        continue
      }

      if (!isRoomColumn && isRoomRow) {
        const leftRoom = roomsByPosition.get(`${roomX},${roomY}`)
        const rightRoom = roomsByPosition.get(`${roomX + 1},${roomY}`)

        if (leftRoom && rightRoom && shouldRenderGraphicMapConnection(leftRoom, rightRoom, 1, 0, connectionMap)) {
          cells.push({
            key,
            kind: 'connector',
            orientation: 'horizontal',
            color: getGraphicMapConnectionColor(leftRoom, rightRoom),
            title: `Connection between rooms ${leftRoom.v ?? 'unknown'} and ${rightRoom.v ?? 'unknown'}`,
          })
          continue
        }
      }

      if (isRoomColumn && !isRoomRow) {
        const topRoom = roomsByPosition.get(`${roomX},${roomY}`)
        const bottomRoom = roomsByPosition.get(`${roomX},${roomY + 1}`)

        if (topRoom && bottomRoom && shouldRenderGraphicMapConnection(topRoom, bottomRoom, 0, 1, connectionMap)) {
          cells.push({
            key,
            kind: 'connector',
            orientation: 'vertical',
            color: getGraphicMapConnectionColor(topRoom, bottomRoom),
            title: `Connection between rooms ${topRoom.v ?? 'unknown'} and ${bottomRoom.v ?? 'unknown'}`,
          })
          continue
        }
      }

      if (!isRoomColumn && !isRoomRow) {
        const northwestRoom = roomsByPosition.get(`${roomX},${roomY}`)
        const northeastRoom = roomsByPosition.get(`${roomX + 1},${roomY}`)
        const southwestRoom = roomsByPosition.get(`${roomX},${roomY + 1}`)
        const southeastRoom = roomsByPosition.get(`${roomX + 1},${roomY + 1}`)
        const hasDescendingDiagonal = Boolean(
          northwestRoom &&
            southeastRoom &&
            shouldRenderGraphicMapConnection(northwestRoom, southeastRoom, 1, 1, connectionMap),
        )
        const hasAscendingDiagonal = Boolean(
          northeastRoom &&
            southwestRoom &&
            shouldRenderGraphicMapConnection(northeastRoom, southwestRoom, -1, 1, connectionMap),
        )

        const descendingColor =
          hasDescendingDiagonal && northwestRoom && southeastRoom
            ? getGraphicMapConnectionColor(northwestRoom, southeastRoom)
            : null
        const ascendingColor =
          hasAscendingDiagonal && northeastRoom && southwestRoom
            ? getGraphicMapConnectionColor(northeastRoom, southwestRoom)
            : null

        if (descendingColor || ascendingColor) {
          const diagonalConnections: string[] = []
          if (hasDescendingDiagonal && northwestRoom && southeastRoom) {
            diagonalConnections.push(`NW-SE between rooms ${northwestRoom.v ?? 'unknown'} and ${southeastRoom.v ?? 'unknown'}`)
          }

          if (hasAscendingDiagonal && northeastRoom && southwestRoom) {
            diagonalConnections.push(`NE-SW between rooms ${northeastRoom.v ?? 'unknown'} and ${southwestRoom.v ?? 'unknown'}`)
          }

          cells.push({
            key,
            kind: 'connector',
            orientation:
              descendingColor && ascendingColor
                ? 'diagonal-cross'
                : descendingColor
                  ? 'diagonal-descending'
                  : 'diagonal-ascending',
            color:
              descendingColor && ascendingColor
                ? mixGraphicMapColor(descendingColor, ascendingColor, 0.5)
                : descendingColor ?? ascendingColor ?? GRAPHIC_MAP_DEFAULT_TILE_COLOR,
            title: `Diagonal connection${diagonalConnections.length > 1 ? 's' : ''}: ${diagonalConnections.join(' · ')}`,
          })
          continue
        }
      }

      cells.push({ key, kind: 'empty', title: 'Unmapped space' })
    }
  }

  return { width, height, cells }
}

function isGraphicMapRoomWithCoordinates(room: GraphicMapRoom): room is GraphicMapRoom & { x: number; y: number } {
  return typeof room.x === 'number' && Number.isFinite(room.x) && typeof room.y === 'number' && Number.isFinite(room.y)
}

function shouldRenderGraphicMapConnection(
  firstRoom: GraphicMapRoom | undefined,
  secondRoom: GraphicMapRoom | undefined,
  offsetX: number,
  offsetY: number,
  connectionMap: GraphicMapConnectionMap,
) {
  if (!firstRoom || !secondRoom || !isGraphicMapRoomWithCoordinates(firstRoom) || !isGraphicMapRoomWithCoordinates(secondRoom)) {
    return false
  }

  return isKnownGraphicMapConnection(firstRoom, secondRoom, offsetX, offsetY, connectionMap)
}

type GraphicMapDirection = 'n' | 'e' | 's' | 'w' | 'nw' | 'ne' | 'se' | 'sw'

type GraphicMapConnectionMap = Record<string, Partial<Record<GraphicMapDirection, string>>>

const GRAPHIC_MAP_DIRECTION_ORDER: GraphicMapDirection[] = ['n', 'e', 's', 'w', 'nw', 'ne', 'se', 'sw']

const GRAPHIC_MAP_OPPOSITE_DIRECTIONS: Record<GraphicMapDirection, GraphicMapDirection> = {
  n: 's',
  e: 'w',
  s: 'n',
  w: 'e',
  nw: 'se',
  ne: 'sw',
  se: 'nw',
  sw: 'ne',
}

const GRAPHIC_MAP_DIRECTION_OFFSETS: Record<GraphicMapDirection, readonly [number, number]> = {
  n: [0, -1],
  e: [1, 0],
  s: [0, 1],
  w: [-1, 0],
  nw: [-1, -1],
  ne: [1, -1],
  se: [1, 1],
  sw: [-1, 1],
}

const GRAPHIC_MAP_CONNECTION_BITS: Record<GraphicMapDirection, number> = {
  n: 1 << 0,
  e: 1 << 1,
  s: 1 << 2,
  w: 1 << 3,
  nw: 1 << 4,
  ne: 1 << 5,
  se: 1 << 6,
  sw: 1 << 7,
}

function isKnownGraphicMapConnection(
  firstRoom: GraphicMapRoom & { x: number; y: number },
  secondRoom: GraphicMapRoom & { x: number; y: number },
  offsetX: number,
  offsetY: number,
  connectionMap: GraphicMapConnectionMap,
) {
  const direction = getGraphicMapDirectionForOffset(offsetX, offsetY)
  if (!direction) {
    return false
  }

  const firstRoomKey = getGraphicMapRoomKey(firstRoom)
  const secondRoomKey = getGraphicMapRoomKey(secondRoom)
  const reverseDirection = GRAPHIC_MAP_OPPOSITE_DIRECTIONS[direction]

  return (
    connectionMap[firstRoomKey]?.[direction] === secondRoomKey ||
    connectionMap[secondRoomKey]?.[reverseDirection] === firstRoomKey
  )
}

function inferGraphicMapConnections(
  rooms: Array<GraphicMapRoom & { x: number; y: number }>,
  minimap?: string,
): GraphicMapConnectionMap {
  const authoritativeConnections = inferGraphicMapConnectionsFromRoomConnectors(rooms)
  if (authoritativeConnections) {
    return authoritativeConnections
  }

  return inferGraphicMapConnectionsFromMinimap(rooms, minimap)
}

function inferGraphicMapConnectionsFromRoomConnectors(
  rooms: Array<GraphicMapRoom & { x: number; y: number }>,
): GraphicMapConnectionMap | null {
  const hasAuthoritativeConnectors = rooms.some((room) => typeof room.c === 'number' && Number.isFinite(room.c))

  if (!hasAuthoritativeConnectors) {
    return null
  }

  const roomsByCoordinate = new Map(rooms.map((room) => [`${room.x},${room.y}`, room] as const))
  const connectionMap: GraphicMapConnectionMap = {}

  for (const room of rooms) {
    const roomKey = getGraphicMapRoomKey(room)
    const connectionMask = typeof room.c === 'number' && Number.isFinite(room.c) ? Math.trunc(room.c) : 0

    for (const direction of GRAPHIC_MAP_DIRECTION_ORDER) {
      if ((connectionMask & GRAPHIC_MAP_CONNECTION_BITS[direction]) === 0) {
        continue
      }

      const [offsetX, offsetY] = GRAPHIC_MAP_DIRECTION_OFFSETS[direction]
      const targetRoom = roomsByCoordinate.get(`${room.x + offsetX},${room.y + offsetY}`)
      if (!targetRoom) {
        continue
      }

      const targetKey = getGraphicMapRoomKey(targetRoom)
      connectionMap[roomKey] = {
        ...(connectionMap[roomKey] ?? {}),
        [direction]: targetKey,
      }
      connectionMap[targetKey] = {
        ...(connectionMap[targetKey] ?? {}),
        [GRAPHIC_MAP_OPPOSITE_DIRECTIONS[direction]]: roomKey,
      }
    }
  }

  return connectionMap
}

type MinimapRoomToken = {
  x: number
  y: number
  row: number
  column: number
}

function inferGraphicMapConnectionsFromMinimap(
  rooms: Array<GraphicMapRoom & { x: number; y: number }>,
  minimap?: string,
): GraphicMapConnectionMap {
  const tokens = parseMinimapRoomTokens(minimap)
  if (!tokens) {
    return {}
  }

  const roomKeysByCoordinate = new Map<string, string>()
  for (const room of rooms) {
    roomKeysByCoordinate.set(`${room.x},${room.y}`, getGraphicMapRoomKey(room))
  }

  const connectionMap: GraphicMapConnectionMap = {}
  const directions: Array<[GraphicMapDirection, number, number]> = [
    ['e', 1, 0],
    ['s', 0, 1],
    ['se', 1, 1],
    ['sw', -1, 1],
  ]

  for (const token of tokens.rooms) {
    const fromKey = roomKeysByCoordinate.get(`${token.x},${token.y}`)
    if (!fromKey) {
      continue
    }

    for (const [direction, offsetX, offsetY] of directions) {
      const neighborToken = tokens.byCoordinate.get(`${token.x + offsetX},${token.y + offsetY}`)
      if (!neighborToken) {
        continue
      }

      const toKey = roomKeysByCoordinate.get(`${neighborToken.x},${neighborToken.y}`)
      if (!toKey) {
        continue
      }

      if (!minimapShowsGraphicMapConnection(tokens.lines, token, neighborToken, direction)) {
        continue
      }

      const reverseDirection = GRAPHIC_MAP_OPPOSITE_DIRECTIONS[direction]
      connectionMap[fromKey] = {
        ...(connectionMap[fromKey] ?? {}),
        [direction]: toKey,
      }
      connectionMap[toKey] = {
        ...(connectionMap[toKey] ?? {}),
        [reverseDirection]: fromKey,
      }
    }
  }

  return connectionMap
}

function parseMinimapRoomTokens(minimap?: string) {
  if (!minimap) {
    return null
  }

  const normalized = stripMudFormatting(minimap).replace(/\r/g, '')
  const lines = normalized.split('\n')
  const rawTokens: Array<{ row: number; column: number; token: string }> = []

  for (const [row, line] of lines.entries()) {
    const matches = line.matchAll(/\[[^\]]\]/g)
    for (const match of matches) {
      if (match.index === undefined) {
        continue
      }

      rawTokens.push({ row, column: match.index, token: match[0] })
    }
  }

  if (rawTokens.length === 0) {
    return null
  }

  const currentToken = rawTokens.find((token) => token.token === '[&]')
  if (!currentToken) {
    return null
  }

  const columnStep = getMinimapAxisStep(rawTokens.map((token) => token.column))
  const rowStep = getMinimapAxisStep(rawTokens.map((token) => token.row))
  if (!columnStep || !rowStep) {
    return null
  }

  const rooms = rawTokens.map<MinimapRoomToken>((token) => ({
    x: Math.round((token.column - currentToken.column) / columnStep),
    y: Math.round((token.row - currentToken.row) / rowStep),
    row: token.row,
    column: token.column,
  }))

  return {
    lines,
    rooms,
    byCoordinate: new Map(rooms.map((room) => [`${room.x},${room.y}`, room])),
  }
}

function getMinimapAxisStep(values: number[]) {
  const uniqueValues = [...new Set(values)].sort((left, right) => left - right)
  let step = 0

  for (let index = 1; index < uniqueValues.length; index += 1) {
    const delta = uniqueValues[index] - uniqueValues[index - 1]
    if (delta <= 0) {
      continue
    }

    step = step === 0 ? delta : greatestCommonDivisor(step, delta)
  }

  return step || null
}

function greatestCommonDivisor(left: number, right: number): number {
  let a = Math.abs(left)
  let b = Math.abs(right)

  while (b !== 0) {
    const next = a % b
    a = b
    b = next
  }

  return a
}

function minimapShowsGraphicMapConnection(
  lines: string[],
  fromToken: MinimapRoomToken,
  toToken: MinimapRoomToken,
  direction: GraphicMapDirection,
) {
  const rowStart = Math.min(fromToken.row, toToken.row)
  const rowEnd = Math.max(fromToken.row, toToken.row)
  const columnStart = Math.min(fromToken.column, toToken.column)
  const columnEnd = Math.max(fromToken.column, toToken.column)

  switch (direction) {
    case 'e': {
      const segment = readMinimapSegment(lines, fromToken.row, fromToken.column + 3, toToken.column)
      return /-/.test(segment)
    }
    case 's': {
      const centerColumn = fromToken.column + 1
      for (let row = fromToken.row + 1; row < toToken.row; row += 1) {
        const segment = readMinimapSegment(lines, row, centerColumn - 1, centerColumn + 2)
        if (/[|+]/.test(segment)) {
          return true
        }
      }
      return false
    }
    case 'se':
      for (let row = rowStart + 1; row < rowEnd; row += 1) {
        const segment = readMinimapSegment(lines, row, columnStart + 2, columnEnd + 1)
        if (/\\/.test(segment)) {
          return true
        }
      }
      return false
    case 'sw':
      for (let row = rowStart + 1; row < rowEnd; row += 1) {
        const segment = readMinimapSegment(lines, row, columnStart, columnEnd)
        if (/\//.test(segment)) {
          return true
        }
      }
      return false
    default:
      return false
  }
}

function readMinimapSegment(lines: string[], row: number, startColumn: number, endColumn: number) {
  const line = lines[row] ?? ''
  return line.slice(Math.max(0, startColumn), Math.max(startColumn, endColumn))
}

function getGraphicMapRoomKey(room: { x: number; y: number; v?: number }) {
  return typeof room.v === 'number' ? `v:${room.v}` : `p:${room.x},${room.y}`
}

function getGraphicMapDirectionForOffset(offsetX: number, offsetY: number): GraphicMapDirection | null {
  switch (`${offsetX},${offsetY}`) {
    case '0,-1':
      return 'n'
    case '1,0':
      return 'e'
    case '0,1':
      return 's'
    case '-1,0':
      return 'w'
    case '-1,-1':
      return 'nw'
    case '1,-1':
      return 'ne'
    case '1,1':
      return 'se'
    case '-1,1':
      return 'sw'
    default:
      return null
  }
}

function clampGraphicMapRadius(radius?: number) {
  if (typeof radius !== 'number' || !Number.isFinite(radius)) {
    return 8
  }

  return Math.max(1, Math.min(8, Math.trunc(radius)))
}

function getGraphicMapSectorColor(sector: number, isIndoors: boolean) {
  const base = GRAPHIC_MAP_SECTOR_COLORS[sector] ?? GRAPHIC_MAP_DEFAULT_TILE_COLOR
  return isIndoors ? mixGraphicMapColor(base, '#d4d4d8', 0.2) : base
}

function getGraphicMapConnectionColor(firstRoom: GraphicMapRoom, secondRoom: GraphicMapRoom) {
  const firstColor = getGraphicMapSectorColor(firstRoom.s ?? -1, firstRoom.i === 1)
  const secondColor = getGraphicMapSectorColor(secondRoom.s ?? -1, secondRoom.i === 1)
  return mixGraphicMapColor(firstColor, secondColor, 0.5)
}

function mixGraphicMapColor(primary: string, secondary: string, ratio: number) {
  const primaryRgb = hexToRgb(primary)
  const secondaryRgb = hexToRgb(secondary)
  if (!primaryRgb || !secondaryRgb) {
    return primary
  }

  const mix = (from: number, to: number) => Math.round(from * (1 - ratio) + to * ratio)

  return `rgb(${mix(primaryRgb[0], secondaryRgb[0])}, ${mix(primaryRgb[1], secondaryRgb[1])}, ${mix(primaryRgb[2], secondaryRgb[2])})`
}

function hexToRgb(value: string): [number, number, number] | null {
  const normalized = value.trim().replace('#', '')
  if (!/^[\da-f]{6}$/i.test(normalized)) {
    return null
  }

  return [0, 2, 4].map((offset) => Number.parseInt(normalized.slice(offset, offset + 2), 16)) as [number, number, number]
}

function getGraphicMapMarkers(specials?: string) {
  if (!specials) {
    return []
  }

  return specials
    .split('')
    .map((special, index) => {
      const marker = GRAPHIC_MAP_MARKER_ICONS[special]
      if (!marker) {
        return null
      }

      return {
        id: `${special}-${index}`,
        icon: marker.icon,
        label: marker.label,
        ...(marker.className ? { className: marker.className } : {}),
      }
    })
    .filter((marker) => marker !== null)
}

function findMatchingMudPresetId(mudPresets: AppSettings['connection']['muds'], host: string, port: number) {
  return mudPresets.find(
    (mud) => mud.host.toLowerCase() === host.trim().toLowerCase() && mud.port === port,
  )?.id
}

function renderMudHtml(value: string) {
  return new AnsiToHtml({ escapeXML: true }).toHtml(convertLuminariColorCodes(value))
}

function convertLuminariColorCodes(value: string) {
  const normalized = value.replace(/\\t/g, KRYNN_COLOR_CHAR)
  let converted = ''

  for (let index = 0; index < normalized.length; index += 1) {
    const current = normalized[index]
    if (current !== LUMINARI_COLOR_CHAR && current !== KRYNN_COLOR_CHAR) {
      converted += current
      continue
    }

    const next = normalized[index + 1]
    if (!next) {
      converted += current
      continue
    }

    if (next === current) {
      converted += current
      index += 1
      continue
    }

    // Krynn's tab-prefixed link markers decorate the enclosed text in a
    // terminal. Web dialogs keep that text and discard the protocol markup.
    if (current === KRYNN_COLOR_CHAR && (next === '(' || next === ')')) {
      index += 1
      continue
    }
    if (current === KRYNN_COLOR_CHAR && next === '<') {
      const endIndex = normalized.indexOf('>', index + 2)
      if (endIndex !== -1) {
        index = endIndex
        continue
      }
    }

    if (next === '[') {
      const endIndex = normalized.indexOf(']', index + 2)
      if (endIndex > index + 2) {
        const luminariRgb = normalized.slice(index + 2, endIndex)
        if (current === KRYNN_COLOR_CHAR) {
          const unicode = /^u(\d+)(?:\/.*)?$/i.exec(luminariRgb)
          if (unicode) {
            const codePoint = Number(unicode[1])
            if (codePoint <= 0x10ffff && !(codePoint >= 0xd800 && codePoint <= 0xdfff)) {
              converted += String.fromCodePoint(codePoint)
            }
            index = endIndex
            continue
          }
          if (/^x/i.test(luminariRgb)) {
            index = endIndex
            continue
          }
        }
        const ansiColor = luminariRgbToAnsi(luminariRgb)
        if (ansiColor) {
          converted += ansiColor
          index = endIndex
          continue
        }
      }
    }

    const luminariColor = LUMINARI_COLOR_CODES[next]
    if (luminariColor !== undefined) {
      converted += luminariColor
      index += 1
      continue
    }

    converted += current
  }

  return converted
}

function luminariRgbToAnsi(code: string) {
  if (!/^[FfBb][0-5]{3}$/.test(code)) {
    return ''
  }

  const isBackground = code[0].toLowerCase() === 'b'
  const [red, green, blue] = code
    .slice(1)
    .split('')
    .map((value) => Number(value) * 51)

  return `\u001b[${isBackground ? 48 : 38};2;${red};${green};${blue}m`
}

function shouldPreservePointerFocus(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) {
    return false
  }

  return Boolean(
    target.closest(
      'dialog, input, textarea, select, button, label, a, summary, [data-prevent-command-focus], [contenteditable="true"]',
    ),
  )
}

function shouldIgnoreKeyBindingTarget(target: EventTarget | null, commandInput: HTMLInputElement | null) {
  if (!(target instanceof HTMLElement)) {
    return false
  }

  if (target === commandInput) {
    return false
  }

  return Boolean(target.closest('dialog, input, textarea, select, button, [contenteditable="true"]'))
}

function hasExpandedSelection() {
  if (typeof window === 'undefined') {
    return false
  }

  const selection = window.getSelection()
  return Boolean(selection && !selection.isCollapsed)
}

function focusCommandInput(input: HTMLInputElement | null) {
  requestAnimationFrame(() => {
    if (!document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]')) input?.focus({ preventScroll: true })
  })
}

function createAnsiConverter() {
  return new AnsiToHtml({
    escapeXML: true,
    newline: true,
    stream: true,
  })
}

export default App
