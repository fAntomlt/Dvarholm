import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Axe,
  Clock,
  Download,
  Eye,
  EyeOff,
  Hammer,
  Minus,
  Moon,
  Move,
  Plus,
  RotateCcw,
  Settings,
  Sun,
  Sunrise,
  Sunset,
  Trash2,
  Upload,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { sfx } from './audio/sfx';
import { ArmyModal } from './components/ArmyModal';
import { BuildMenu, type PlacingItem } from './components/BuildMenu';
import { CaravanModal } from './components/CaravanModal';
import { CityTransferPanel } from './components/CityTransferPanel';
import { ConquestModal } from './components/ConquestModal';
import { IncomingBigWarModal } from './components/IncomingBigWarModal';
import { RuinsPanel } from './components/RuinsPanel';
import { SiegeWarPanel } from './components/SiegeWarPanel';
import { WarChronicleView } from './components/WarChronicleView';
import { getTotalWoundedSoldiers } from './engine/army';
import { createEnemySiegeCitySnapshot, createRuinsCitySnapshot } from './engine/conquest';
import type { ConquestWarReport } from './engine/types';
import { DelvesModal } from './components/DelvesModal';
import {
  GameNotifications,
  type GameNotificationItem,
  type NotificationDelta,
} from './components/GameNotifications';
import {
  IsometricEstate,
  type MapEffectEvent,
  type MovingEntity,
} from './components/IsometricEstate';
import { MastersForge } from './components/MastersForge';
import { PetitionModal } from './components/PetitionModal';
import { RoyalCourt } from './components/RoyalCourt';
import { SettlerModal } from './components/SettlerModal';
import { WildsActivity } from './components/WildsActivity';
import { WorldMapModal } from './components/WorldMapModal';
import {
  AGES,
  ARTISANAL_RECIPES,
  BUILDINGS,
  CROPS,
  EXPEDITION_REGIONS,
  HERO_DEFS,
  HUSBANDRY,
  SETTLER_FAMILIES,
  getBuildingTier,
  getUpgradeCost,
} from './engine/catalog';
import {
  canAfford,
  getAdjacencyBonusMultiplier,
  getAssignedWorkersTotal,
  getCurrentSeason,
  getHarvestYieldPreview,
  getHusbandryPending,
  getMaxWorkersForBuilding,
  getPassiveRatesBreakdown,
  getPopulationCap,
  getSeasonCropSpeedMultiplier,
} from './engine/simulation';
import { worldTransport } from './engine/transport';
import type { GameCommand, NaturalNode, RealmState, ResourceKey, Season } from './engine/types';

const ROMAN_AGES = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];

type InspectableStat = ResourceKey | 'hearth' | 'morale' | 'population' | 'age';

const RESOURCE_META: { key: ResourceKey; label: string; icon: string; desc: string }[] = [
  {
    key: 'wood',
    label: 'Timber',
    icon: '/assets/icons/res_wood.png',
    desc: 'Felled by woodcutters from valley trees. Essential for raising structures, cottages, and pens.',
  },
  {
    key: 'stone',
    label: 'Cut Stone',
    icon: '/assets/icons/res_stone.png',
    desc: 'Quarried from highland outcrops. Required for higher-tier stone buildings, keeps, and walls.',
  },
  {
    key: 'food',
    label: 'Provisions',
    icon: '/assets/icons/res_food.png',
    desc: 'Grown on estate farm plots, orchards, and livestock pens. Feeds villagers and equips expeditions.',
  },
  {
    key: 'gold',
    label: 'Gold Crowns',
    icon: '/assets/icons/res_gold.png',
    desc: 'Collected in taxes, trade, and vineyards. Used to buy seeds, build structures, and wager in Court.',
  },
  {
    key: 'iron',
    label: 'Forged Iron',
    icon: '/assets/icons/res_iron.png',
    desc: "Smelted at the Master's Forge and Stone Quarries. Used for weapons, shields, tools, and upgrades.",
  },
  {
    key: 'firewood',
    label: 'Firewood',
    icon: '/assets/icons/res_firewood.png',
    desc: 'Split logs burned in the Great Hearth to keep villagers warm and productive — especially in Winter.',
  },
  {
    key: 'herbs',
    label: 'Apothecary Herbs',
    icon: '/assets/icons/res_herbs.png',
    desc: 'Grown in herb plots, apiaries, or gathered from wild bushes. Brewed into salves for chills and heroes.',
  },
];

const RESOURCE_ICON_MAP: Record<ResourceKey, string> = {
  wood: '/assets/icons/res_wood.png',
  stone: '/assets/icons/res_stone.png',
  food: '/assets/icons/res_food.png',
  gold: '/assets/icons/res_gold.png',
  iron: '/assets/icons/res_iron.png',
  firewood: '/assets/icons/res_firewood.png',
  herbs: '/assets/icons/res_herbs.png',
};

function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

export function App() {
  const [state, setState] = useState<RealmState>(() => worldTransport.load());
  const [now, setNow] = useState<number>(() => Date.now());
  const [selectedBuildingId, setSelectedBuildingId] = useState<string | null>(null);
  const [selectedPlotId, setSelectedPlotId] = useState<string | null>(null);
  const [selectedHusbandryId, setSelectedHusbandryId] = useState<string | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [movingEntity, setMovingEntity] = useState<MovingEntity | null>(null);
  const [placingItem, setPlacingItem] = useState<PlacingItem | null>(null);
  const [caravanRefused, setCaravanRefused] = useState<{ visitId: string; keys: string[] }>({
    visitId: '',
    keys: [],
  });
  const [inspectedStat, setInspectedStat] = useState<InspectableStat | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [buildMenuOpen, setBuildMenuOpen] = useState(false);
  const [forgeOpen, setForgeOpen] = useState(false);
  const [forgeTargetBuildId, setForgeTargetBuildId] = useState<string | null>(null);
  const [courtOpen, setCourtOpen] = useState(false);
  const [wildsOpen, setWildsOpen] = useState(false);
  const [delvesOpen, setDelvesOpen] = useState(false);
  const [worldOpen, setWorldOpen] = useState(false);
  const [armyOpen, setArmyOpen] = useState(false);
  const [conquestOpen, setConquestOpen] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);
  const [bigWarModalOpen, setBigWarModalOpen] = useState(false);
  const [siegeView, setSiegeView] = useState<{ territoryId: string; isAttacking: boolean } | null>(null);
  const [ruinsViewId, setRuinsViewId] = useState<string | null>(null);
  const [warResultReport, setWarResultReport] = useState<ConquestWarReport | null>(null);
  const lastSeenReportIdRef = useRef<string | null>(state.conquest?.warReports?.[0]?.id ?? null);

  // Detect newly completed Conquest/Big War report -> auto-exit siege view & pop centered Chronicle modal!
  useEffect(() => {
    const newest = state.conquest?.warReports?.[0];
    if (newest && newest.id !== lastSeenReportIdRef.current) {
      lastSeenReportIdRef.current = newest.id;
      setSiegeView(null);
      setWarResultReport(newest);
    }
  }, [state.conquest?.warReports]);

  // If currently viewing ruins and clearing finishes -> automatically close ruins view & enter the cleared city!
  useEffect(() => {
    if (!ruinsViewId || !state.conquest) return;
    const t = state.conquest.territories.find((x) => x.id === ruinsViewId);
    if (t && t.status === 'owned') {
      setRuinsViewId(null);
      dispatch({ type: 'SWITCH_CITY', territoryId: t.id });
    }
  }, [ruinsViewId, state.conquest?.territories]);
  const [worldInitialView, setWorldInitialView] = useState<'map' | 'delves' | 'war' | 'reports'>('map');
  const [petitionOpen, setPetitionOpen] = useState(false);
  const [settlerOpen, setSettlerOpen] = useState(false);
  const [caravanOpen, setCaravanOpen] = useState(false);
  const [seedCategory, setSeedCategory] = useState<'quick' | 'staple' | 'herb' | 'rare'>('quick');
  const [muted, setMuted] = useState(false);
  const [cozyMode, setCozyMode] = useState(false);
  const [dayPhase, setDayPhase] = useState<'dawn' | 'noon' | 'dusk' | 'night'>('noon');
  const [activeNotification, setActiveNotification] = useState<GameNotificationItem | null>(null);
  const notifSeq = useRef(1);
  const notifFadeTimerRef = useRef<number | null>(null);
  const notifRemoveTimerRef = useRef<number | null>(null);
  const [effects, setEffects] = useState<MapEffectEvent[]>([]);
  const fxSeq = useRef(1);
  const prevBuildingLevels = useRef<Record<string, number>>({});
  const prevArtisanalTotals = useRef<Record<string, number> | null>(null);
  const [unclaimedCrafted, setUnclaimedCrafted] = useState(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const clearNotifTimers = () => {
    if (notifFadeTimerRef.current) {
      window.clearTimeout(notifFadeTimerRef.current);
      notifFadeTimerRef.current = null;
    }
    if (notifRemoveTimerRef.current) {
      window.clearTimeout(notifRemoveTimerRef.current);
      notifRemoveTimerRef.current = null;
    }
  };

  useEffect(() => clearNotifTimers, []);

  const pushEffect = (fx: Omit<MapEffectEvent, 'id'>) => {
    const id = fxSeq.current++;
    setEffects((prev) => [...prev.slice(-12), { ...fx, id }]);
  };

  const dispatch = (cmd: GameCommand) => {
    setState((prev) => worldTransport.dispatch(prev, cmd));
  };

  const dismissNotification = (id: number) => {
    clearNotifTimers();
    setActiveNotification((cur) => (cur && cur.id === id ? { ...cur, exiting: true } : cur));
    notifRemoveTimerRef.current = window.setTimeout(() => {
      setActiveNotification((cur) => (cur && cur.id === id ? null : cur));
    }, 260);
  };

  const notify = (item: Omit<GameNotificationItem, 'id'>) => {
    clearNotifTimers();
    const id = notifSeq.current++;
    setActiveNotification({ ...item, id, exiting: false });
    notifFadeTimerRef.current = window.setTimeout(() => {
      setActiveNotification((cur) => (cur && cur.id === id ? { ...cur, exiting: true } : cur));
      notifRemoveTimerRef.current = window.setTimeout(() => {
        setActiveNotification((cur) => (cur && cur.id === id ? null : cur));
      }, 260);
    }, 2100);
  };

  const showToast = (msg: string, icon = '/assets/icons/ui_estate.png', tone: GameNotificationItem['tone'] = 'gold') => {
    notify({ title: msg, icon, tone });
  };

  const clearSelection = () => {
    setSelectedBuildingId(null);
    setSelectedPlotId(null);
    setSelectedHusbandryId(null);
    setSelectedNodeId(null);
    setMovingEntity(null);
  };

  useEffect(() => {
    for (const b of state.buildings) {
      const prevLv = prevBuildingLevels.current[b.id];
      if (prevLv !== undefined && b.level > prevLv) {
        sfx.playFanfare();
        pushEffect({
          kind: 'level_up',
          gridX: b.gridX,
          gridY: b.gridY,
          label:
            b.type === 'keep'
              ? `Age ${Math.min(7, b.level)} — Territory Expanded!`
              : `Completed Lv.${b.level}!`,
        });
        notify({
          title: `${BUILDINGS[b.type].name} Lv.${b.level}`,
          subtitle: b.type === 'keep' ? `Entered Age ${Math.min(7, b.level)} — Territory Expanded!` : 'Construction complete!',
          icon: '/assets/icons/ui_estate.png',
          tone: 'epic',
        });
      }
      prevBuildingLevels.current[b.id] = b.level;
    }
  }, [state.buildings]);

  // Watch Kitchen/Brewery completions in the background -> fire chill notification + dock badge!
  useEffect(() => {
    const cur = state.artisanal ?? { bread: 0, ale: 0, salve: 0 };
    if (!prevArtisanalTotals.current) {
      prevArtisanalTotals.current = { ...cur };
      return;
    }
    let newlyDone = 0;
    let lastLabel = '';
    for (const key of Object.keys(ARTISANAL_RECIPES) as (keyof typeof ARTISANAL_RECIPES)[]) {
      const diff = (cur[key] ?? 0) - (prevArtisanalTotals.current[key] ?? 0);
      if (diff > 0) {
        newlyDone += diff;
        lastLabel = ARTISANAL_RECIPES[key].name;
      }
    }
    prevArtisanalTotals.current = { ...cur };
    if (newlyDone > 0) {
      sfx.playFanfare();
      if (!courtOpen) setUnclaimedCrafted((c) => c + newlyDone);
      notify({
        title: `${lastLabel} Ready!`,
        subtitle: 'Finished in Kitchen — ready to sell at Caravan',
        icon: '/assets/icons/res_food.png',
        tone: 'good',
      });
    }
  }, [state.artisanal, courtOpen]);

  const latestStateRef = useRef(state);
  latestStateRef.current = state;

  useEffect(() => {
    const onUnload = () => worldTransport.save(latestStateRef.current);
    window.addEventListener('beforeunload', onUnload);
    const id = window.setInterval(() => {
      const t = Date.now();
      setNow(t);
      setState((prev) => worldTransport.dispatch(prev, { type: 'TICK', now: t }));
    }, 1000);
    return () => {
      window.removeEventListener('beforeunload', onUnload);
      window.clearInterval(id);
    };
  }, []);

  const seasonInfo = useMemo(() => getCurrentSeason(state, now), [state, now]);
  const ageDef = AGES[state.age - 1] ?? AGES[0];

  const selectedBuilding = useMemo(
    () => state.buildings.find((b) => b.id === selectedBuildingId) ?? null,
    [state.buildings, selectedBuildingId],
  );
  const selectedPlot = useMemo(
    () => state.plots.find((p) => p.id === selectedPlotId) ?? null,
    [state.plots, selectedPlotId],
  );
  const selectedHusbandry = useMemo(
    () => (state.husbandry ?? []).find((u) => u.id === selectedHusbandryId) ?? null,
    [state.husbandry, selectedHusbandryId],
  );
  const selectedNode = useMemo(
    () => (state.naturalNodes ?? []).find((n) => n.id === selectedNodeId) ?? null,
    [state.naturalNodes, selectedNodeId],
  );

  const activeBuilds = [
    ...state.buildings
      .filter((b) => Boolean(b.construction))
      .map((b) => ({
        id: b.id,
        name: BUILDINGS[b.type].name.split(' ')[0],
        job: b.construction!,
      })),
    ...(state.husbandry ?? [])
      .filter((u) => Boolean(u.construction))
      .map((u) => ({
        id: u.id,
        name: HUSBANDRY[u.defId]?.name ?? 'Pen',
        job: u.construction!,
      })),
  ];
  const growingPlots = state.plots.filter((p) => p.stage === 'growing' && p.cropId);
  const activeCrafting = state.craftingQueue ?? [];
  const readyPlots = state.plots.filter((p) => p.stage === 'ready' || p.stage === 'overgrown');
  const readyHusbandryUnits = (state.husbandry ?? []).filter(
    (u) => !u.construction && getHusbandryPending(u, now).ready,
  );
  const totalReadyHarvests = readyPlots.length + readyHusbandryUnits.length;

  const assignedTotal = getAssignedWorkersTotal(state);
  const idleWorkers = Math.max(0, state.population - assignedTotal);
  const stewardBuffActive =
    state.stewardReturnBuffUntil !== null && now < state.stewardReturnBuffUntil;

  const handleMoveEntity = (entity: MovingEntity, gx: number, gy: number) => {
    sfx.playAnvilStrike(1, false);
    if (entity.kind === 'building') {
      dispatch({ type: 'MOVE_BUILDING', buildingId: entity.id, gridX: gx, gridY: gy });
    } else if (entity.kind === 'plot') {
      dispatch({ type: 'MOVE_PLOT', plotId: entity.id, gridX: gx, gridY: gy });
    } else {
      dispatch({ type: 'MOVE_HUSBANDRY', unitId: entity.id, gridX: gx, gridY: gy });
    }
    setMovingEntity(null);
    pushEffect({ kind: 'upgrade_start', gridX: gx, gridY: gy });
    showToast('Relocated cleanly!');
  };

  const handlePlaceItem = (item: PlacingItem, gx: number, gy: number) => {
    sfx.playCoin();
    const t = Date.now();
    if (item.kind === 'building') {
      dispatch({ type: 'PLACE_BUILDING', buildingType: item.buildingType, gridX: gx, gridY: gy, now: t });
      pushEffect({ kind: 'upgrade_start', gridX: gx, gridY: gy, label: `Building ${item.label}!` });
      notify({
        title: `Building ${item.label}`,
        subtitle: 'Scaffolding raised — construction started',
        icon: '/assets/icons/ui_estate.png',
        tone: 'gold',
      });
    } else if (item.kind === 'plot') {
      dispatch({ type: 'ADD_PLOT', gridX: gx, gridY: gy });
      pushEffect({ kind: 'harvest', gridX: gx, gridY: gy, label: 'Tilled Farm Plot!' });
      notify({
        title: 'Farm Plot Tilled',
        subtitle: 'Click plot to plant seasonal crops',
        icon: '/assets/icons/res_food.png',
        tone: 'good',
      });
    } else {
      dispatch({ type: 'PLACE_HUSBANDRY', defId: item.defId, gridX: gx, gridY: gy, now: t });
      pushEffect({ kind: 'harvest', gridX: gx, gridY: gy, label: `Built ${item.label}!` });
      notify({
        title: `Building ${item.label}`,
        subtitle: 'Construction timer started',
        icon: '/assets/icons/res_food.png',
        tone: 'gold',
      });
    }
    setPlacingItem(null);
  };

  const handleExportSave = () => {
    const json = worldTransport.exportJson(state);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dvarholm_save_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Save exported.');
  };

  const handleImportSave = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const imported = worldTransport.importJson(String(reader.result));
        setState(imported);
        setSettingsOpen(false);
        showToast('Save file loaded!');
      } catch {
        showToast('Invalid save file.');
      }
    };
    reader.readAsText(file);
  };

  const anyModalOpen =
    forgeOpen ||
    courtOpen ||
    wildsOpen ||
    delvesOpen ||
    worldOpen ||
    armyOpen ||
    conquestOpen ||
    transferOpen ||
    bigWarModalOpen ||
    Boolean(warResultReport) ||
    petitionOpen ||
    settlerOpen ||
    caravanOpen ||
    settingsOpen;

  const siegeTerritory = siegeView && state.conquest
    ? state.conquest.territories.find((t) => t.id === siegeView.territoryId) ?? null
    : null;
  const ruinsTerritory = ruinsViewId && state.conquest
    ? state.conquest.territories.find((t) => t.id === ruinsViewId) ?? null
    : null;
  const estateViewState = (() => {
    if (ruinsViewId && ruinsTerritory) {
      const snap = createRuinsCitySnapshot(ruinsTerritory);
      return {
        ...state,
        buildings: snap.buildings,
        plots: snap.plots,
        naturalNodes: snap.naturalNodes,
        husbandry: snap.husbandry,
        hearth: snap.hearth,
        population: snap.population,
        sickVillagers: 0,
        army: snap.army,
        activePetitioner: null,
        activeSettler: null,
        activeCaravan: null,
        pendingRaids: [],
      };
    }
    if (!siegeView || !siegeTerritory) return state;
    if (siegeView.isAttacking) {
      const snap = createEnemySiegeCitySnapshot(siegeTerritory);
      return {
        ...state,
        buildings: snap.buildings,
        plots: snap.plots,
        naturalNodes: snap.naturalNodes,
        husbandry: snap.husbandry,
        hearth: snap.hearth,
        population: snap.population,
        sickVillagers: 0,
        army: snap.army,
        activePetitioner: null,
        activeSettler: null,
        activeCaravan: null,
        pendingRaids: [],
      };
    }
    const defCity = state.conquest?.cities[siegeView.territoryId];
    if (!defCity) return state;
    return {
      ...state,
      buildings: defCity.buildings,
      plots: defCity.plots,
      naturalNodes: defCity.naturalNodes,
      husbandry: defCity.husbandry,
      hearth: defCity.hearth,
      population: defCity.population,
      sickVillagers: defCity.sickVillagers,
      army: defCity.army,
      activePetitioner: null,
      activeSettler: null,
      activeCaravan: null,
      pendingRaids: [],
    };
  })();

  return (
    <div className="game-shell">
      <IsometricEstate
        state={estateViewState}
        now={now}
        selectedBuildingId={siegeView || ruinsViewId ? null : selectedBuildingId}
        selectedPlotId={siegeView || ruinsViewId ? null : selectedPlotId}
        selectedHusbandryId={siegeView || ruinsViewId ? null : selectedHusbandryId}
        selectedNodeId={siegeView || ruinsViewId ? null : selectedNodeId}
        movingEntity={siegeView || ruinsViewId ? null : movingEntity}
        placingItem={siegeView || ruinsViewId ? null : placingItem}
        dayPhase={dayPhase}
        effects={effects}
        paused={anyModalOpen}
        battleMode={Boolean(siegeView)}
        ruinsMode={Boolean(ruinsViewId)}
        onSelectBuilding={(id) => {
          setMovingEntity(null);
          setInspectedStat(null);
          if (id) setBuildMenuOpen(false);
          setSelectedBuildingId(id);
        }}
        onSelectPlot={(id) => {
          setMovingEntity(null);
          setInspectedStat(null);
          if (id) setBuildMenuOpen(false);
          setSelectedPlotId(id);
        }}
        onSelectHusbandry={(id) => {
          setMovingEntity(null);
          setInspectedStat(null);
          if (id) setBuildMenuOpen(false);
          setSelectedHusbandryId(id);
        }}
        onSelectNode={(node: NaturalNode | null) => {
          setMovingEntity(null);
          setInspectedStat(null);
          if (node) setBuildMenuOpen(false);
          setSelectedNodeId(node?.id ?? null);
        }}
        onMoveEntityTo={handleMoveEntity}
        onPlaceItemAt={handlePlaceItem}
        onOpenPetitioner={() => setPetitionOpen(true)}
        onOpenSettler={() => setSettlerOpen(true)}
        onOpenCaravan={() => setCaravanOpen(true)}
        onOpenWar={() => {
          setWorldInitialView('war');
          setWorldOpen(true);
        }}
      />

      <GameNotifications
        item={activeNotification}
        onDismiss={dismissNotification}
      />

      {/* Active Placement Mode Banner */}
      {placingItem && (
        <div className="placement-banner">
          <span>
            Placing <strong>{placingItem.label}</strong> — click any highlighted green tile
          </span>
          <button
            className="icon-btn"
            style={{ height: 26, padding: '0 8px' }}
            onClick={() => setPlacingItem(null)}
          >
            <X size={13} /> Cancel
          </button>
        </div>
      )}

      {cozyMode ? (
        <div className="cozy-corner">
          <img
            src="/assets/icons/res_hearth.png"
            alt="Hearth"
            className="res-icon"
            style={{ opacity: state.hearth.lit ? 1 : 0.4 }}
          />
          <span className="res-val">{Math.round(state.hearth.fuel)}%</span>
          <button className="icon-btn" onClick={() => setCozyMode(false)} title="Restore HUD">
            <Eye size={15} />
          </button>
        </div>
      ) : (
        <>
          <header className="hud-top">
            <button
              className={`hud-age-medallion clickable ${inspectedStat === 'age' ? 'active' : ''}`}
              onClick={() => setInspectedStat((cur) => (cur === 'age' ? null : 'age'))}
              title={`Age ${state.age}: ${ageDef.name} — click for Age & Season info`}
            >
              <div className="age-crest">
                <span className="age-crest-lbl">AGE</span>
                <span>{ROMAN_AGES[state.age - 1] ?? 'I'}</span>
              </div>
              <div className="season-readout">
                <span className="season-name">{seasonInfo.season}</span>
                <span className="season-day">
                  Day {seasonInfo.dayInSeason}/{seasonInfo.daysPerSeason}
                </span>
              </div>
            </button>

            <div className="resource-ledger">
              {RESOURCE_META.map((r) => (
                <button
                  key={r.key}
                  className={`res-cell clickable ${inspectedStat === r.key ? 'active' : ''}`}
                  onClick={() => setInspectedStat((cur) => (cur === r.key ? null : r.key))}
                  title={`${r.label} — click for passive rate & details`}
                >
                  <img src={r.icon} alt={r.label} className="res-icon" />
                  <span className="res-val">{Math.floor(state.resources[r.key])}</span>
                </button>
              ))}

              <button
                className={`res-cell clickable ${inspectedStat === 'population' ? 'active' : ''}`}
                onClick={() =>
                  setInspectedStat((cur) => (cur === 'population' ? null : 'population'))
                }
                title={`Total Villagers (${assignedTotal} working, ${Math.max(0, state.population - assignedTotal)} idle)`}
              >
                <Users size={17} color="#e9c576" />
                <span className="res-val">{state.population}</span>
              </button>

              <button
                className={`res-cell clickable ${inspectedStat === 'hearth' ? 'active' : ''} ${
                  !state.hearth.lit ? 'hearth-cold-warn' : ''
                }`}
                onClick={() => setInspectedStat((cur) => (cur === 'hearth' ? null : 'hearth'))}
                title={
                  !state.hearth.lit
                    ? 'WARNING: Great Hearth is COLD!'
                    : stewardBuffActive
                      ? "Steward's Return Buff Active!"
                      : 'Great Hearth Fuel'
                }
              >
                <img
                  src="/assets/icons/res_hearth.png"
                  alt="Hearth"
                  className="res-icon"
                  style={{ opacity: state.hearth.lit ? 1 : 0.35 }}
                />
                <span className="res-val">{Math.round(state.hearth.fuel)}%</span>
              </button>

              <button
                className={`res-cell clickable ${inspectedStat === 'morale' ? 'active' : ''}`}
                onClick={() => setInspectedStat((cur) => (cur === 'morale' ? null : 'morale'))}
                title="Realm Morale"
              >
                <img src="/assets/icons/res_morale.png" alt="Morale" className="res-icon" />
                <span className="res-val">{Math.round(state.morale)}%</span>
              </button>
            </div>

            <div className="hud-actions">
              <button
                className="icon-btn ember"
                onClick={() => {
                  sfx.playBellows();
                  const keep = state.buildings.find((b) => b.type === 'keep');
                  dispatch({ type: 'STOKE_HEARTH', now: Date.now() });
                  if (keep) {
                    pushEffect({
                      kind: 'stoke',
                      gridX: keep.gridX,
                      gridY: keep.gridY,
                      label: '+35% Hearth',
                    });
                  }
                }}
                disabled={state.resources.firewood < 10}
                title="Stoke Great Hearth (-10 Firewood, +35% Fuel)"
              >
                <img src="/assets/icons/res_hearth.png" alt="Stoke" />
              </button>

              <button
                className={`icon-btn ${state.banner === 'war' ? 'war' : ''}`}
                onClick={() => {
                  sfx.playFanfare();
                  dispatch({ type: 'TOGGLE_BANNER' });
                  showToast(
                    state.banner === 'truce'
                      ? 'Banner of War raised (+20% output).'
                      : 'Royal Truce raised (Homeland shielded).',
                  );
                }}
                title={
                  state.banner === 'war'
                    ? 'Banner of War Active (+20% yield)'
                    : 'Royal Truce Active (Protected)'
                }
              >
                <img
                  src={
                    state.banner === 'war'
                      ? '/assets/icons/ui_war.png'
                      : '/assets/icons/ui_truce.png'
                  }
                  alt="Banner"
                />
              </button>

              <button
                className="icon-btn"
                onClick={() => setMuted(sfx.toggleMute())}
                title={muted ? 'Unmute SFX' : 'Mute SFX'}
              >
                {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
              </button>

              <button
                className="icon-btn"
                onClick={() => setCozyMode(true)}
                title="Cozy Diorama View"
              >
                <EyeOff size={16} />
              </button>

              <button
                className="icon-btn"
                onClick={() => setSettingsOpen((o) => !o)}
                title="Settings, Seasons Preview & Saves"
              >
                <Settings size={16} />
              </button>
            </div>
          </header>

          {/* Offline Return Summary Modal */}
          {state.lastOfflineSummary && (
            <div className="modal-backdrop">
              <div className="parchment-panel modal-card">
                <div className="parchment-head">
                  <span className="parchment-title">Steward&apos;s Return Report</span>
                  <button
                    className="close-btn"
                    onClick={() => dispatch({ type: 'DISMISS_OFFLINE_SUMMARY' })}
                  >
                    ×
                  </button>
                </div>
                <p className="popover-desc">
                  You were away for{' '}
                  <strong>{formatCountdown(state.lastOfflineSummary.elapsedMs)}</strong>:
                </p>
                <div className="cost-row">
                  {Object.entries(state.lastOfflineSummary.gained)
                    .filter(([, v]) => (v ?? 0) >= 1)
                    .map(([k, v]) => (
                      <span key={k} className="cost-item">
                        <img src={RESOURCE_ICON_MAP[k as ResourceKey]} alt={k} />+
                        {Math.floor(v ?? 0)}
                      </span>
                    ))}
                </div>
                {state.lastOfflineSummary.completedBuildings.length > 0 && (
                  <div className="popover-rate-row">
                    <span>Completed</span>
                    <strong style={{ color: '#26632c' }}>
                      {state.lastOfflineSummary.completedBuildings.join(', ')}
                    </strong>
                  </div>
                )}
                {state.lastOfflineSummary.readyCrops > 0 && (
                  <div className="popover-rate-row">
                    <span>Crops Ready</span>
                    <strong style={{ color: '#26632c' }}>
                      {state.lastOfflineSummary.readyCrops} plot(s)
                    </strong>
                  </div>
                )}
                {state.lastOfflineSummary.readyHusbandry > 0 && (
                  <div className="popover-rate-row">
                    <span>Orchards & Pens Ready</span>
                    <strong style={{ color: '#26632c' }}>
                      {state.lastOfflineSummary.readyHusbandry} ready
                    </strong>
                  </div>
                )}
                {state.lastOfflineSummary.hearthWentCold && (
                  <div className="popover-rate-row" style={{ color: '#9c2d25' }}>
                    <span>Great Hearth</span>
                    <strong>Burned cold! Stoke now.</strong>
                  </div>
                )}
                {state.lastOfflineSummary.ranOutOfFood && (
                  <div className="popover-rate-row" style={{ color: '#9c2d25' }}>
                    <span>Granary Empty</span>
                    <strong>Villagers ran out of Food!</strong>
                  </div>
                )}
                {state.lastOfflineSummary.overgrownPlots > 0 && (
                  <div className="popover-rate-row" style={{ color: '#8a4c14' }}>
                    <span>Overgrown Plots</span>
                    <strong>{state.lastOfflineSummary.overgrownPlots} weedy</strong>
                  </div>
                )}
                <button
                  className="parchment-btn gold"
                  style={{ width: '100%', marginTop: 12 }}
                  onClick={() => dispatch({ type: 'DISMISS_OFFLINE_SUMMARY' })}
                >
                  Resume Rule
                </button>
              </div>
            </div>
          )}

          {/* Settings, Save Backup & Season/Day Preview Modal */}
          {settingsOpen && (
            <div className="modal-backdrop" onClick={() => setSettingsOpen(false)}>
              <div className="parchment-panel modal-card" onClick={(e) => e.stopPropagation()}>
                <div className="parchment-head">
                  <span className="parchment-title">Realm Settings & Saves</span>
                  <button className="close-btn" onClick={() => setSettingsOpen(false)}>
                    ×
                  </button>
                </div>

                <div style={{ fontSize: 11, fontWeight: 700, marginBottom: 4 }}>
                  Season & Lighting Preview
                </div>
                <div style={{ display: 'flex', gap: 4, marginBottom: 8 }}>
                  {(['spring', 'summer', 'autumn', 'winter'] as Season[]).map((s) => (
                    <button
                      key={s}
                      className={`seed-tab ${seasonInfo.season === s ? 'active' : ''}`}
                      onClick={() => dispatch({ type: 'SET_SEASON_OVERRIDE', season: s })}
                    >
                      {s}
                    </button>
                  ))}
                </div>
                <div style={{ display: 'flex', gap: 4, marginBottom: 12 }}>
                  {(
                    [
                      ['dawn', <Sunrise size={13} key="d" />],
                      ['noon', <Sun size={13} key="n" />],
                      ['dusk', <Sunset size={13} key="du" />],
                      ['night', <Moon size={13} key="ni" />],
                    ] as const
                  ).map(([ph, icon]) => (
                    <button
                      key={ph}
                      className={`seed-tab ${dayPhase === ph ? 'active' : ''}`}
                      style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 4 }}
                      onClick={() => setDayPhase(ph)}
                    >
                      {icon} {ph}
                    </button>
                  ))}
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                  <button className="parchment-btn gold" onClick={handleExportSave}>
                    <Download size={14} /> Export Save (.json)
                  </button>
                  <button className="parchment-btn" onClick={() => fileInputRef.current?.click()}>
                    <Upload size={14} /> Import Save (.json)
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".json"
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleImportSave(f);
                      e.target.value = '';
                    }}
                  />
                  <button
                    className="parchment-btn gold"
                    onClick={() => {
                      sfx.playFanfare();
                      dispatch({ type: 'GRANT_TEST_RESOURCES', amount: 9999 });
                      setSettingsOpen(false);
                      showToast('+9,999 of all materials added!', '/assets/icons/res_gold.png', 'gold');
                    }}
                  >
                    <Plus size={14} /> +9,999 All Materials (Test)
                  </button>
                  <button
                    className="parchment-btn"
                    onClick={() => {
                      dispatch({ type: 'SIMULATE_OFFLINE_HOURS', hours: 4, now: Date.now() });
                      setSettingsOpen(false);
                    }}
                  >
                    <Clock size={14} /> Simulate +4h Offline Return
                  </button>
                  <button
                    className="parchment-btn"
                    style={{ background: '#78221c', borderColor: '#c95c50' }}
                    onClick={() => {
                      if (window.confirm('Reset Dvarholm to a fresh realm?')) {
                        setState(worldTransport.reset());
                        clearSelection();
                        setSettingsOpen(false);
                      }
                    }}
                  >
                    <RotateCcw size={14} /> Reset Realm
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Clickable Age / Resource / Population / Hearth / Morale Popover */}
          {inspectedStat && (
            <div className="parchment-panel resource-popover">
              {inspectedStat === 'age' ? (
                <>
                  <div className="parchment-head">
                    <span className="parchment-title">
                      Age {ROMAN_AGES[state.age - 1] ?? state.age}: {ageDef.name}
                    </span>
                    <button className="close-btn" onClick={() => setInspectedStat(null)}>
                      ×
                    </button>
                  </div>
                  <p className="popover-desc">{ageDef.description}</p>
                  <div className="popover-rate-row">
                    <span>How to Advance</span>
                    <strong>Upgrade Great Keep</strong>
                  </div>
                  <div className="popover-rate-row" style={{ marginTop: 4 }}>
                    <span>Current Season</span>
                    <strong style={{ textTransform: 'capitalize' }}>
                      {seasonInfo.season} (Day {seasonInfo.dayInSeason}/{seasonInfo.daysPerSeason})
                    </strong>
                  </div>
                  <div className="popover-rate-row" style={{ marginTop: 4 }}>
                    <span>Season Effect</span>
                    <strong style={{ color: seasonInfo.season === 'winter' ? '#9c2d25' : '#26632c' }}>
                      {seasonInfo.season === 'winter'
                        ? 'Hearth burns 2.5× faster'
                        : 'Favored crops grow +25% faster'}
                    </strong>
                  </div>
                </>
              ) : inspectedStat === 'population' ? (
                <>
                  <div className="parchment-head">
                    <span className="parchment-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <Users size={16} /> Villagers & Housing
                    </span>
                    <button className="close-btn" onClick={() => setInspectedStat(null)}>
                      ×
                    </button>
                  </div>
                  <p className="popover-desc">
                    Assign villagers to buildings to boost passive production (+20% per worker).
                    Build <strong>Timber Cottages</strong> from the Build Menu to grow your
                    population!
                  </p>
                  <div className="popover-rate-row">
                    <span>Assigned Workers</span>
                    <strong>{assignedTotal}</strong>
                  </div>
                  <div className="popover-rate-row">
                    <span>Idle Villagers</span>
                    <strong style={{ color: '#26632c' }}>{idleWorkers}</strong>
                  </div>
                  <div className="popover-rate-row">
                    <span>Housing Capacity</span>
                    <strong>{state.population}</strong>
                  </div>
                </>
              ) : inspectedStat === 'hearth' ? (
                <>
                  <div className="parchment-head">
                    <span className="parchment-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <img src="/assets/icons/res_hearth.png" alt="" style={{ width: 20, height: 20 }} />
                      Great Hearth
                    </span>
                    <button className="close-btn" onClick={() => setInspectedStat(null)}>
                      ×
                    </button>
                  </div>
                  <p className="popover-desc">
                    Keeps your settlement warm and productive. If the Hearth burns cold in Winter,
                    production drops up to 40%.
                  </p>
                  <div className="popover-rate-row">
                    <span>Current Fuel</span>
                    <strong>
                      {Math.round(state.hearth.fuel)}% ({state.hearth.lit ? 'Lit' : 'Cold'})
                    </strong>
                  </div>
                  <div className="popover-rate-row">
                    <span>Burn Rate ({seasonInfo.season})</span>
                    <strong style={{ color: '#9c2d25' }}>
                      -{seasonInfo.season === 'winter' ? '6.5' : '2.5'}% / hr
                    </strong>
                  </div>
                </>
              ) : inspectedStat === 'morale' ? (
                <>
                  <div className="parchment-head">
                    <span className="parchment-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <img src="/assets/icons/res_morale.png" alt="" style={{ width: 20, height: 20 }} />
                      Realm Morale
                    </span>
                    <button className="close-btn" onClick={() => setInspectedStat(null)}>
                      ×
                    </button>
                  </div>
                  <p className="popover-desc">
                    High morale boosts all passive building production across Dvarholm.
                  </p>
                  <div className="popover-rate-row">
                    <span>Production Bonus</span>
                    <strong style={{ color: '#26632c' }}>
                      {Math.round((0.7 + (state.morale / 100) * 0.3) * 100)}% Efficiency
                    </strong>
                  </div>
                  {(state.sickVillagers ?? 0) > 0 && (
                    <div style={{ marginTop: 8 }}>
                      <div className="popover-rate-row" style={{ color: '#9c2d25' }}>
                        <span>Winter Chills</span>
                        <strong>{state.sickVillagers} sick villagers</strong>
                      </div>
                      <button
                        className="parchment-btn gold"
                        style={{ width: '100%', marginTop: 6 }}
                        disabled={
                          (state.artisanal?.salve ?? 0) <= 0 &&
                          state.resources.herbs < (state.sickVillagers ?? 0) * 4
                        }
                        onClick={() => {
                          sfx.playFanfare();
                          dispatch({ type: 'HEAL_VILLAGERS' });
                          showToast('Villagers healed! Morale restored.');
                        }}
                      >
                        {(state.artisanal?.salve ?? 0) > 0
                          ? 'Heal All (1 Apothecary Salve)'
                          : `Heal All (${(state.sickVillagers ?? 0) * 4} Herbs)`}
                      </button>
                    </div>
                  )}
                </>
              ) : (
                (() => {
                  const meta = RESOURCE_META.find((r) => r.key === inspectedStat)!;
                  const bd = getPassiveRatesBreakdown(state, inspectedStat, now);
                  return (
                    <>
                      <div className="parchment-head">
                        <span className="parchment-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <img src={meta.icon} alt="" style={{ width: 20, height: 20 }} />
                          {meta.label}
                        </span>
                        <button className="close-btn" onClick={() => setInspectedStat(null)}>
                          ×
                        </button>
                      </div>
                      <p className="popover-desc">{meta.desc}</p>
                      <div className="popover-rate-row">
                        <span>Stored</span>
                        <strong>{Math.floor(state.resources[inspectedStat])}</strong>
                      </div>
                      <div className="popover-rate-row">
                        <span>{bd.upkeepPerHour ? 'Net Income' : 'Passive Income'}</span>
                        <strong
                          style={{
                            color:
                              bd.totalPerHour > 0
                                ? '#26632c'
                                : bd.totalPerHour < 0
                                  ? '#a82c24'
                                  : '#634932',
                          }}
                        >
                          {bd.totalPerHour >= 0 ? '+' : ''}
                          {bd.totalPerHour.toFixed(1)} / hr
                        </strong>
                      </div>
                      {bd.upkeepPerHour && (
                        <div className="popover-rate-row" style={{ color: '#8f3028', fontSize: 11 }}>
                          <span>Villager Upkeep ({state.population} pop)</span>
                          <strong>-{bd.upkeepPerHour.toFixed(1)} / hr</strong>
                        </div>
                      )}
                      {bd.sources.length > 0 ? (
                        <div className="popover-sources">
                          {bd.sources.map((src) => (
                            <div key={src.name} className="popover-source-item">
                              <span>
                                {src.name} Lv.{src.level}
                                {src.synergyPct > 0 ? ` +${src.synergyPct}%` : ''}
                              </span>
                              <strong>+{src.amountPerHour.toFixed(1)}/h</strong>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div style={{ fontSize: 11, color: '#634932', marginTop: 6 }}>
                          Build a Stone Quarry, Woodcutter&apos;s Lodge, or farm plots from the Build Menu.
                        </div>
                      )}
                      <div
                        style={{
                          fontSize: 11,
                          color: '#634932',
                          marginTop: 8,
                          borderTop: '1px solid rgba(99,73,50,0.25)',
                          paddingTop: 6,
                        }}
                      >
                        Global Multiplier: <strong>{Math.round(bd.globalMultiplier * 100)}%</strong>
                        {bd.bannerWar ? ' (War Banner +20%)' : ''}
                      </div>
                    </>
                  );
                })()
              )}
            </div>
          )}

          {/* RIGHT SIDE — Live Timers, Ready Harvests, Crafting & Visitors Strip */}
          <aside className="hud-right">
            {!siegeView && !ruinsViewId && (activeBuilds.length > 0 ||
              activeCrafting.length > 0 ||
              growingPlots.length > 0 ||
              totalReadyHarvests > 0 ||
              state.activePetitioner ||
              state.activeSettler ||
              state.activeCaravan ||
              (state.expeditions ?? []).length > 0 ||
              (state.pendingRaids ?? []).some((r) => !r.resolved) ||
              Boolean(state.conquest?.activeBigWar)) && (
              <div className="queue-strip">
                {/* Milestone 2: Active Defensive Big War Alert */}
                {state.conquest?.activeBigWar && (
                  <button
                    className="queue-ready-btn raid"
                    onClick={() => {
                      setConquestOpen(false);
                      setTransferOpen(false);
                      setBigWarModalOpen(true);
                    }}
                  >
                    <img src="/assets/icons/ui_war.png" alt="" />
                    <span>
                      {state.conquest.activeBigWar.phase === 'warning'
                        ? `BIG WAR: ${state.conquest.cities[state.conquest.activeBigWar.targetCityId]?.name ?? 'City'}`
                        : `SIEGE: ${state.conquest.cities[state.conquest.activeBigWar.targetCityId]?.name ?? 'City'}`}
                    </span>
                    <span className="queue-ready-tag">
                      {formatCountdown(
                        (state.conquest.activeBigWar.phase === 'warning'
                          ? state.conquest.activeBigWar.warningEndsAt
                          : state.conquest.activeBigWar.battleEndsAt) - now,
                      )}
                    </span>
                  </button>
                )}

                {/* Incoming or Active Bandit War Warning */}
                {(state.pendingRaids ?? [])
                  .filter((r) => !r.resolved)
                  .map((raid) => (
                    <button
                      key={raid.id}
                      className="queue-ready-btn raid"
                      onClick={() => {
                        setWorldInitialView('war');
                        setWorldOpen(true);
                      }}
                    >
                      <img src="/assets/icons/ui_world.png" alt="" />
                      <span>
                        {raid.phase === 'fighting' ? `WAR: ${raid.attackerName}` : raid.attackerName}
                      </span>
                      <span className="queue-ready-tag">
                        {raid.phase === 'fighting'
                          ? formatCountdown((raid.battleEndsAt ?? now) - now)
                          : formatCountdown(raid.arrivesAt - now)}
                      </span>
                    </button>
                  ))}

                {/* Ready or Active World Expeditions */}
                {(state.expeditions ?? []).map((exp) => {
                  const done = now >= exp.endsAt;
                  return (
                    <button
                      key={exp.id}
                      className={`queue-ready-btn ${done ? '' : 'gold'}`}
                      onClick={() => setWorldOpen(true)}
                    >
                      <img src="/assets/icons/ui_world.png" alt="" />
                      <span>{exp.name || EXPEDITION_REGIONS.find((r) => r.id === exp.regionId)?.name || 'Expedition'}</span>
                      <span className="queue-ready-tag">
                        {done ? 'Claim' : formatCountdown(exp.endsAt - now)}
                      </span>
                    </button>
                  );
                })}
                {/* Ready / Unclaimed Action Shortcuts */}
                {totalReadyHarvests > 0 && (
                  <button
                    className="queue-ready-btn"
                    onClick={() => {
                      if (readyPlots[0]) {
                        clearSelection();
                        setSelectedPlotId(readyPlots[0].id);
                      } else if (readyHusbandryUnits[0]) {
                        clearSelection();
                        setSelectedHusbandryId(readyHusbandryUnits[0].id);
                      }
                    }}
                  >
                    <img src="/assets/icons/res_food.png" alt="" />
                    <span>
                      {totalReadyHarvests} Ready Harvest{totalReadyHarvests > 1 ? 's' : ''}
                    </span>
                    <span className="queue-ready-tag">Claim</span>
                  </button>
                )}

                {state.activePetitioner && (
                  <button className="queue-ready-btn gold" onClick={() => setPetitionOpen(true)}>
                    <img src="/assets/icons/ui_court.png" alt="" />
                    <span>Petitioner at Keep</span>
                    <span className="queue-ready-tag">Meet</span>
                  </button>
                )}

                {state.activeSettler && (
                  <button className="queue-ready-btn" onClick={() => setSettlerOpen(true)}>
                    <img src="/assets/icons/ui_estate.png" alt="" />
                    <span>Settlers at Gate</span>
                    <span className="queue-ready-tag">Welcome</span>
                  </button>
                )}

                {state.activeCaravan && (
                  <button className="queue-ready-btn gold" onClick={() => setCaravanOpen(true)}>
                    <img src="/assets/icons/res_gold.png" alt="" />
                    <span>Caravan on Road</span>
                    <span className="queue-ready-tag">
                      {formatCountdown(state.activeCaravan.departsAt - now)}
                    </span>
                  </button>
                )}

                {activeBuilds.map((entry) => {
                  const job = entry.job;
                  const remaining = Math.max(0, job.endsAt - now);
                  const total = Math.max(1, job.endsAt - job.startedAt);
                  const pct = Math.min(100, ((total - remaining) / total) * 100);
                  return (
                    <div key={entry.id} className="queue-entry">
                      <div className="queue-header">
                        <span className="queue-left">
                          <img src="/assets/icons/ui_forge.png" alt="Build" />
                          <span>
                            {entry.name} Lv.{job.targetLevel}
                          </span>
                        </span>
                        <span style={{ color: '#f4cf6e' }}>{formatCountdown(remaining)}</span>
                      </div>
                      <div className="queue-bar">
                        <div className="queue-bar-fill" style={{ width: `${pct}%` }} />
                      </div>
                      <div style={{ display: 'flex', gap: 4 }}>
                        {(state.storedBeams ?? 0) > 0 && (
                          <button
                            className="icon-btn ember"
                            style={{ height: 26, fontSize: 11, flex: 1 }}
                            onClick={() => {
                              sfx.playAnvilStrike(1, true);
                              dispatch({
                                type: 'USE_STORED_BEAM',
                                buildingId: entry.id,
                                now: Date.now(),
                              });
                              notify({
                                title: 'Applied Stockpiled Beam (-60s)',
                                icon: '/assets/icons/bp_beams.png',
                                tone: 'good',
                              });
                            }}
                            title="Use 1 stockpiled Beam to shave 60s off this build"
                          >
                            <img src="/assets/icons/bp_beams.png" alt="" style={{ width: 14, height: 14 }} />
                            <span>Use Beam ({state.storedBeams})</span>
                          </button>
                        )}
                        <button
                          className="icon-btn"
                          style={{ height: 26, fontSize: 11, flex: 1 }}
                          onClick={() => {
                            setForgeTargetBuildId(entry.id);
                            setForgeOpen(true);
                          }}
                          title={`Open Master's Forge to craft Reinforced Beams for ${entry.name}`}
                        >
                          <img
                            src="/assets/icons/ui_forge.png"
                            alt=""
                            style={{ width: 15, height: 15 }}
                          />
                          <span>Forge</span>
                        </button>
                      </div>
                    </div>
                  );
                })}

                {activeCrafting.map((job) => {
                  const rec = ARTISANAL_RECIPES[job.recipeId];
                  const remaining = Math.max(0, job.endsAt - now);
                  const total = Math.max(1, job.endsAt - job.startedAt);
                  const pct = Math.min(100, ((total - remaining) / total) * 100);
                  return (
                    <div
                      key={job.id}
                      className="queue-entry"
                      style={{ cursor: 'pointer' }}
                      onClick={() => {
                        setUnclaimedCrafted(0);
                        setCourtOpen(true);
                      }}
                    >
                      <div className="queue-header">
                        <span className="queue-left">
                          <img src="/assets/icons/ui_court.png" alt="Crafting" />
                          <span>{rec.name}</span>
                        </span>
                        <span style={{ color: '#f0b86e' }}>{formatCountdown(remaining)}</span>
                      </div>
                      <div className="queue-bar">
                        <div
                          className="queue-bar-fill"
                          style={{ width: `${pct}%`, background: '#d99341' }}
                        />
                      </div>
                    </div>
                  );
                })}

                {growingPlots.map((p) => {
                  const crop = CROPS[p.cropId!];
                  const remaining = Math.max(0, (p.maturesAt ?? now) - now);
                  const total = Math.max(1, (p.maturesAt ?? now) - (p.plantedAt ?? now));
                  const pct = Math.min(100, ((total - remaining) / total) * 100);
                  return (
                    <div key={p.id} className="queue-entry">
                      <div className="queue-header">
                        <span className="queue-left">
                          <img src="/assets/icons/res_food.png" alt="Crop" />
                          <span>{crop.name}</span>
                        </span>
                        <span style={{ color: '#a2e88b' }}>{formatCountdown(remaining)}</span>
                      </div>
                      <div className="queue-bar">
                        <div
                          className="queue-bar-fill"
                          style={{ width: `${pct}%`, background: '#7bc96f' }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* RIGHT SIDE — Object Status Inspectors (right below Active Queue, where they belong!) */}
            {/* Building Inspector */}
            {!siegeView && !ruinsViewId && selectedBuilding && (
              <div className="parchment-panel">
                <div className="parchment-head">
                  <span className="parchment-title">
                    {BUILDINGS[selectedBuilding.type].name} • Lv.{selectedBuilding.level}
                  </span>
                  <button className="close-btn" onClick={clearSelection} title="Close">
                    ×
                  </button>
                </div>

                <div style={{ fontSize: 12, color: '#634932', marginBottom: 6 }}>
                  Tier:{' '}
                  <strong style={{ textTransform: 'capitalize' }}>
                    {getBuildingTier(selectedBuilding.level)}
                  </strong>
                  {(() => {
                    const adj = getAdjacencyBonusMultiplier(state, selectedBuilding);
                    return adj.multiplier > 1 ? (
                      <span style={{ color: '#26632c', fontWeight: 700 }}>
                        {' '}
                        • +{Math.round((adj.multiplier - 1) * 100)}% Synergy
                      </span>
                    ) : null;
                  })()}
                </div>

                <div className="worker-row">
                  <span style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12 }}>
                    <Users size={13} /> Workers:{' '}
                    <strong>
                      {selectedBuilding.assignedWorkers}/
                      {getMaxWorkersForBuilding(selectedBuilding.level)}
                    </strong>
                    <span style={{ fontSize: 10, color: '#634932' }}>({idleWorkers} idle)</span>
                  </span>
                  <div style={{ display: 'flex', gap: 4 }}>
                    <button
                      className="parchment-btn"
                      style={{ padding: '2px 6px' }}
                      disabled={selectedBuilding.assignedWorkers <= 0}
                      onClick={() =>
                        dispatch({
                          type: 'ASSIGN_WORKER',
                          buildingId: selectedBuilding.id,
                          delta: -1,
                        })
                      }
                    >
                      <Minus size={11} />
                    </button>
                    <button
                      className="parchment-btn"
                      style={{ padding: '2px 6px' }}
                      disabled={
                        idleWorkers <= 0 ||
                        selectedBuilding.assignedWorkers >=
                          getMaxWorkersForBuilding(selectedBuilding.level)
                      }
                      onClick={() =>
                        dispatch({
                          type: 'ASSIGN_WORKER',
                          buildingId: selectedBuilding.id,
                          delta: 1,
                        })
                      }
                    >
                      <Plus size={11} />
                    </button>
                  </div>
                </div>

                {selectedBuilding.damaged ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: '#a6261d' }}>
                      {selectedBuilding.repairJob
                        ? `Restoring (${formatCountdown(selectedBuilding.repairJob.endsAt - now)})`
                        : 'Damaged in Big War — production halted!'}
                    </div>
                    {!selectedBuilding.repairJob && (
                      <button
                        className="parchment-btn gold"
                        style={{ width: '100%' }}
                        onClick={() => {
                          sfx.playAnvilStrike(1, true);
                          dispatch({
                            type: 'START_BUILDING_REPAIR',
                            buildingId: selectedBuilding.id,
                            now: Date.now(),
                          });
                          notify({
                            title: `Restoring ${BUILDINGS[selectedBuilding.type].name}`,
                            subtitle: 'Villagers reassigned to repair structure',
                            icon: '/assets/icons/ui_build.png',
                            tone: 'gold',
                          });
                        }}
                      >
                        <Hammer size={13} /> Restore Building ({Math.min(3, Math.max(1, selectedBuilding.level))} Villagers)
                      </button>
                    )}
                  </div>
                ) : !selectedBuilding.construction ? (
                  <>
                    <div className="cost-row">
                      {Object.entries(
                        getUpgradeCost(selectedBuilding.type, selectedBuilding.level),
                      ).map(([k, v]) => {
                        const key = k as ResourceKey;
                        const has = state.resources[key] >= (v ?? 0);
                        return (
                          <span key={k} className={`cost-item ${has ? '' : 'missing'}`}>
                            <img src={RESOURCE_ICON_MAP[key]} alt={k} />
                            {v}
                          </span>
                        );
                      })}
                    </div>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        className="parchment-btn gold"
                        style={{ flex: 1 }}
                        disabled={
                          selectedBuilding.level >= BUILDINGS[selectedBuilding.type].maxLevel ||
                          !canAfford(
                            state.resources,
                            getUpgradeCost(selectedBuilding.type, selectedBuilding.level),
                          )
                        }
                        onClick={() => {
                          sfx.playCoin();
                          dispatch({
                            type: 'START_UPGRADE',
                            buildingId: selectedBuilding.id,
                            now: Date.now(),
                          });
                          pushEffect({
                            kind: 'upgrade_start',
                            gridX: selectedBuilding.gridX,
                            gridY: selectedBuilding.gridY,
                            label: 'Building!',
                          });
                          notify({
                            title: `Upgrading ${BUILDINGS[selectedBuilding.type].name}`,
                            subtitle: `Target Level ${selectedBuilding.level + 1}`,
                            icon: '/assets/icons/ui_estate.png',
                            tone: 'gold',
                          });
                        }}
                      >
                        <Hammer size={13} /> Upgrade
                      </button>
                      <button
                        className={`parchment-btn ${
                          movingEntity?.id === selectedBuilding.id ? 'gold' : ''
                        }`}
                        onClick={() => {
                          const next =
                            movingEntity?.id === selectedBuilding.id
                              ? null
                              : ({ kind: 'building', id: selectedBuilding.id } as const);
                          setMovingEntity(next);
                          if (next) showToast('Drag the building to a green tile, or click a tile.');
                        }}
                        title="Move Building (Drag & Drop)"
                      >
                        <Move size={13} />
                      </button>
                    </div>
                  </>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: '#8a4c14' }}>
                      Under construction ({formatCountdown(selectedBuilding.construction.endsAt - now)})
                    </div>
                    <div style={{ display: 'flex', gap: 6 }}>
                      {(state.storedBeams ?? 0) > 0 && (
                        <button
                          className="parchment-btn"
                          style={{ flex: 1, fontSize: 11 }}
                          onClick={() => {
                            sfx.playAnvilStrike(1, true);
                            dispatch({
                              type: 'USE_STORED_BEAM',
                              buildingId: selectedBuilding.id,
                              now: Date.now(),
                            });
                            notify({
                              title: 'Applied Stockpiled Beam (-60s)',
                              icon: '/assets/icons/bp_beams.png',
                              tone: 'good',
                            });
                          }}
                        >
                          Use Beam ({state.storedBeams})
                        </button>
                      )}
                      <button
                        className="parchment-btn gold"
                        style={{ flex: 1, fontSize: 11 }}
                        onClick={() => {
                          setForgeTargetBuildId(selectedBuilding.id);
                          setForgeOpen(true);
                        }}
                      >
                        <Hammer size={12} /> Forge Beams
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Physical Husbandry (Orchard / Livestock Pen) Inspector */}
            {selectedHusbandry &&
              (() => {
                const def = HUSBANDRY[selectedHusbandry.defId];
                if (!def) return null;
                const hInfo = getHusbandryPending(selectedHusbandry, now);
                const upScale = Math.pow(1.9, selectedHusbandry.level);
                const upCost: Partial<Record<ResourceKey, number>> = {};
                for (const [k, v] of Object.entries(def.buyCost)) {
                  if (v !== undefined) upCost[k as ResourceKey] = Math.round(v * upScale);
                }
                const fillPct = hInfo.cap > 0 ? Math.min(100, (hInfo.pending / hInfo.cap) * 100) : 0;
                return (
                  <div className="parchment-panel">
                    <div className="parchment-head">
                      <span className="parchment-title">
                        {def.name} • Lv.{selectedHusbandry.level}
                      </span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                        <button
                          className={`parchment-btn ${
                            movingEntity?.id === selectedHusbandry.id ? 'gold' : ''
                          }`}
                          style={{ padding: '3px 6px' }}
                          onClick={() => {
                            const next =
                              movingEntity?.id === selectedHusbandry.id
                                ? null
                                : ({ kind: 'husbandry', id: selectedHusbandry.id } as const);
                            setMovingEntity(next);
                            if (next) showToast('Drag pen/orchard to a green tile, or click a tile.');
                          }}
                          title="Move Pen / Orchard"
                        >
                          <Move size={12} />
                        </button>
                        <button className="close-btn" onClick={clearSelection}>
                          ×
                        </button>
                      </div>
                    </div>
                    <p className="popover-desc">{def.description}</p>
                    <div className="popover-rate-row" style={{ marginBottom: 4 }}>
                      <span>Cycle Rate</span>
                      <strong>
                        +{Math.round(def.yieldAmount * (1 + (selectedHusbandry.level - 1) * 0.35))}{' '}
                        {def.yieldResource} / {Math.round(def.cycleSeconds / 60)}m
                      </strong>
                    </div>
                    {!selectedHusbandry.construction && (
                      <div style={{ marginBottom: 8 }}>
                        <div className="popover-rate-row" style={{ marginBottom: 3 }}>
                          <span>Stored Harvest</span>
                          <strong style={{ color: hInfo.isFull ? '#9c382c' : '#26632c' }}>
                            {hInfo.pending} / {hInfo.cap} {hInfo.isFull ? '(FULL)' : ''}
                          </strong>
                        </div>
                        <div className="queue-bar" style={{ height: 7 }}>
                          <div
                            className="queue-bar-fill"
                            style={{
                              width: `${fillPct}%`,
                              background: hInfo.isFull ? '#c98532' : '#5e9c4c',
                            }}
                          />
                        </div>
                      </div>
                    )}

                    {selectedHusbandry.construction ? (
                      <div style={{ fontSize: 12, fontWeight: 700, color: '#8a4c14', marginBottom: 8 }}>
                        Under construction ({formatCountdown(selectedHusbandry.construction.endsAt - now)})
                      </div>
                    ) : hInfo.ready ? (
                      <button
                        className="parchment-btn gold"
                        style={{
                          width: '100%',
                          marginBottom: 8,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 6,
                        }}
                        onClick={() => {
                          sfx.playHarvest();
                          const gain = hInfo.pending;
                          dispatch({
                            type: 'COLLECT_HUSBANDRY',
                            unitId: selectedHusbandry.id,
                            now: Date.now(),
                          });
                          pushEffect({
                            kind: 'harvest',
                            gridX: selectedHusbandry.gridX,
                            gridY: selectedHusbandry.gridY,
                            label: `+${gain} ${def.yieldResource}`,
                          });
                          notify({
                            title: `${def.name} Collected`,
                            icon: RESOURCE_ICON_MAP[def.yieldResource],
                            tone: 'good',
                            deltas: [{ resource: def.yieldResource, amount: gain }],
                          });
                          // Auto-advance to the next ready harvest so players can chain-collect smoothly!
                          const nextReadyHusb = readyHusbandryUnits.find(
                            (u) => u.id !== selectedHusbandry.id,
                          );
                          if (nextReadyHusb) {
                            setSelectedHusbandryId(nextReadyHusb.id);
                          } else if (readyPlots[0]) {
                            setSelectedHusbandryId(null);
                            setSelectedPlotId(readyPlots[0].id);
                          }
                        }}
                      >
                        <img
                          src={RESOURCE_ICON_MAP[def.yieldResource]}
                          alt=""
                          style={{ width: 16, height: 16 }}
                        />
                        Collect +{hInfo.pending} {def.yieldResource}
                      </button>
                    ) : (
                      <div style={{ fontSize: 12, color: '#634932', marginBottom: 8 }}>
                        Next harvest ready in <strong>{formatCountdown(hInfo.nextCycleMs)}</strong>
                      </div>
                    )}

                    {!selectedHusbandry.construction && selectedHusbandry.level < 5 && (
                      <>
                        <div className="cost-row">
                          {Object.entries(upCost).map(([k, v]) => {
                            const key = k as ResourceKey;
                            const has = state.resources[key] >= (v ?? 0);
                            return (
                              <span key={k} className={`cost-item ${has ? '' : 'missing'}`}>
                                <img src={RESOURCE_ICON_MAP[key]} alt={k} />
                                {v}
                              </span>
                            );
                          })}
                        </div>
                        <button
                          className="parchment-btn"
                          style={{ width: '100%' }}
                          disabled={!canAfford(state.resources, upCost)}
                          onClick={() => {
                            sfx.playCoin();
                            dispatch({
                              type: 'UPGRADE_HUSBANDRY',
                              unitId: selectedHusbandry.id,
                              now: Date.now(),
                            });
                            pushEffect({
                              kind: 'upgrade_start',
                              gridX: selectedHusbandry.gridX,
                              gridY: selectedHusbandry.gridY,
                              label: 'Upgrading!',
                            });
                          }}
                        >
                          <Hammer size={12} /> Upgrade Lv.{selectedHusbandry.level + 1}
                        </button>
                      </>
                    )}
                  </div>
                );
              })()}

            {/* Natural Node Inspector (Gather OR Clear to free buildable land!) */}
            {selectedNode && (
              <div className="parchment-panel">
                <div className="parchment-head">
                  <span className="parchment-title">
                    {selectedNode.kind === 'tree'
                      ? 'Valley Timber Tree'
                      : selectedNode.kind === 'rock'
                        ? 'Stone Outcrop'
                        : 'Wild Berry Bush'}
                  </span>
                  <button className="close-btn" onClick={clearSelection}>
                    ×
                  </button>
                </div>
                <p className="popover-desc">
                  Villagers gather here automatically. You can actively harvest on cooldown, or
                  clear this tile completely to make room for buildings.
                </p>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    className="parchment-btn gold"
                    style={{ flex: 1 }}
                    disabled={Boolean(
                      selectedNode.lastGatheredAt && now - selectedNode.lastGatheredAt < 180_000,
                    )}
                    onClick={() => {
                      sfx.playHarvest();
                      dispatch({ type: 'GATHER_NODE', nodeId: selectedNode.id, now: Date.now() });
                      const resKey: ResourceKey =
                        selectedNode.kind === 'tree'
                          ? 'wood'
                          : selectedNode.kind === 'rock'
                            ? 'stone'
                            : 'herbs';
                      const amt = selectedNode.kind === 'tree' ? 2 : selectedNode.kind === 'rock' ? 2 : 1;
                      const lbl =
                        selectedNode.kind === 'tree'
                          ? '+2 Timber'
                          : selectedNode.kind === 'rock'
                            ? '+2 Stone'
                            : '+1 Herbs';
                      pushEffect({
                        kind: 'harvest',
                        gridX: selectedNode.gridX,
                        gridY: selectedNode.gridY,
                        label: lbl,
                      });
                      notify({
                        title: 'Resources Gathered',
                        icon: RESOURCE_ICON_MAP[resKey],
                        tone: 'good',
                        deltas: [{ resource: resKey, amount: amt }],
                      });
                    }}
                  >
                    <Axe size={13} /> Gather
                  </button>
                  <button
                    className="parchment-btn"
                    onClick={() => {
                      sfx.playAnvilStrike(1, false);
                      const resKey: ResourceKey =
                        selectedNode.kind === 'tree'
                          ? 'wood'
                          : selectedNode.kind === 'rock'
                            ? 'stone'
                            : 'herbs';
                      const amt = selectedNode.kind === 'tree' ? 8 : selectedNode.kind === 'rock' ? 6 : 4;
                      const lbl =
                        selectedNode.kind === 'tree'
                          ? '+8 Timber'
                          : selectedNode.kind === 'rock'
                            ? '+6 Stone'
                            : '+4 Herbs';
                      pushEffect({
                        kind: 'harvest',
                        gridX: selectedNode.gridX,
                        gridY: selectedNode.gridY,
                        label: `Cleared (${lbl})`,
                      });
                      notify({
                        title: 'Land Cleared',
                        subtitle: 'Tile is now open for building',
                        icon: RESOURCE_ICON_MAP[resKey],
                        tone: 'gold',
                        deltas: [{ resource: resKey, amount: amt }],
                      });
                      dispatch({ type: 'CLEAR_NODE', nodeId: selectedNode.id });
                      setSelectedNodeId(null);
                    }}
                    title="Clear obstacle permanently for bonus mats & open build space"
                  >
                    <Trash2 size={13} /> Clear
                  </button>
                </div>
              </div>
            )}

            {/* Farm Plot Inspector */}
            {selectedPlot && (
              <div className="parchment-panel">
                <div className="parchment-head">
                  <span className="parchment-title">Farm Plot</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    <button
                      className={`parchment-btn ${
                        movingEntity?.id === selectedPlot.id ? 'gold' : ''
                      }`}
                      style={{ padding: '3px 6px' }}
                      onClick={() => {
                        const next =
                          movingEntity?.id === selectedPlot.id
                            ? null
                            : ({ kind: 'plot', id: selectedPlot.id } as const);
                        setMovingEntity(next);
                        if (next) showToast('Drag the farm plot to a green tile, or click a tile.');
                      }}
                      title="Move Farm Plot (Drag & Drop)"
                    >
                      <Move size={12} />
                    </button>
                    <button className="close-btn" onClick={clearSelection} title="Close">
                      ×
                    </button>
                  </div>
                </div>

                {selectedPlot.stage === 'ready' || selectedPlot.stage === 'overgrown' ? (
                  <button
                    className="parchment-btn gold"
                    style={{ width: '100%' }}
                    onClick={() => {
                      sfx.playHarvest();
                      const crop = selectedPlot.cropId ? CROPS[selectedPlot.cropId] : null;
                      const exactYield =
                        crop && selectedPlot.cropId
                          ? getHarvestYieldPreview(state, selectedPlot.cropId, selectedPlot.stage as 'ready' | 'overgrown', now)
                          : 0;
                      dispatch({ type: 'HARVEST_PLOT', plotId: selectedPlot.id, now: Date.now() });
                      pushEffect({
                        kind: 'harvest',
                        gridX: selectedPlot.gridX,
                        gridY: selectedPlot.gridY,
                        label: crop ? `+${exactYield} ${crop.yieldResource}` : 'Harvested!',
                      });
                      if (crop) {
                        const deltas: NotificationDelta[] = [{ resource: crop.yieldResource, amount: exactYield }];
                        if (selectedPlot.stage === 'overgrown') {
                          deltas.push({ resource: 'herbs', amount: 2 });
                        }
                        notify({
                          title: `${crop.name} Harvested`,
                          subtitle: selectedPlot.stage === 'overgrown' ? 'Cleared weeds (+2 Wild Herbs)' : undefined,
                          icon: RESOURCE_ICON_MAP[crop.yieldResource],
                          tone: 'good',
                          deltas,
                        });
                      }
                      // Auto-advance to the next ready plot or husbandry pen!
                      const nextReadyPlot = readyPlots.find((p) => p.id !== selectedPlot.id);
                      if (nextReadyPlot) {
                        setSelectedPlotId(nextReadyPlot.id);
                      } else if (readyHusbandryUnits[0]) {
                        setSelectedPlotId(null);
                        setSelectedHusbandryId(readyHusbandryUnits[0].id);
                      }
                    }}
                  >
                    <img
                      src="/assets/icons/res_food.png"
                      alt=""
                      style={{ width: 18, height: 18 }}
                    />
                    {selectedPlot.stage === 'overgrown' ? 'Clear & Harvest' : 'Harvest'}
                  </button>
                ) : selectedPlot.stage === 'empty' ? (
                  <>
                    <div className="seed-tabs">
                      {(['quick', 'staple', 'herb', 'rare'] as const).map((cat) => (
                        <button
                          key={cat}
                          className={`seed-tab ${seedCategory === cat ? 'active' : ''}`}
                          onClick={() => setSeedCategory(cat)}
                        >
                          {cat}
                        </button>
                      ))}
                    </div>
                    {(() => {
                      const tabCrops = Object.values(CROPS).filter(
                        (c) => c.category === seedCategory,
                      );
                      const minGold = Math.min(...tabCrops.map((c) => c.seedCostGold));
                      return state.resources.gold < minGold ? (
                        <div className="seed-gold-warn">
                          <img src="/assets/icons/res_gold.png" alt="Gold" />
                          <span>
                            Not enough Gold ({Math.floor(state.resources.gold)}g / {minGold}g needed)
                          </span>
                        </div>
                      ) : null;
                    })()}
                    <div className="seed-grid">
                      {Object.values(CROPS)
                        .filter((c) => c.category === seedCategory)
                        .map((crop) => {
                          const isSeasonFav = crop.preferredSeason === seasonInfo.season;
                          const spd = getSeasonCropSpeedMultiplier(
                            seasonInfo.season,
                            crop.preferredSeason,
                          );
                          const effSec = Math.round(crop.growSeconds / spd);
                          const missingGold = state.resources.gold < crop.seedCostGold;
                          return (
                            <button
                              key={crop.id}
                              className="seed-btn"
                              disabled={missingGold}
                              title={
                                missingGold
                                  ? `Needs ${crop.seedCostGold} Gold (you have ${Math.floor(state.resources.gold)}g)`
                                  : `Sow ${crop.name}`
                              }
                              onClick={() => {
                                sfx.playHarvest();
                                dispatch({
                                  type: 'PLANT_CROP',
                                  plotId: selectedPlot.id,
                                  cropId: crop.id,
                                  now: Date.now(),
                                });
                                pushEffect({
                                  kind: 'harvest',
                                  gridX: selectedPlot.gridX,
                                  gridY: selectedPlot.gridY,
                                  label: `Sowed ${crop.name.split(' ')[1] ?? crop.name}`,
                                });
                              }}
                            >
                              <strong style={{ color: '#2b1b0e' }}>
                                {crop.name} {isSeasonFav ? '★' : ''}
                              </strong>
                              <span
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: 4,
                                  color: '#634932',
                                }}
                              >
                                {effSec >= 60 ? `${Math.round(effSec / 60)}m` : `${effSec}s`}
                                {' • '}
                                <span
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 2,
                                    color: missingGold ? '#a6261d' : '#634932',
                                    fontWeight: missingGold ? 700 : 400,
                                  }}
                                >
                                  <img
                                    src="/assets/icons/res_gold.png"
                                    alt="g"
                                    style={{ width: 12, height: 12 }}
                                  />
                                  {crop.seedCostGold}
                                </span>
                              </span>
                            </button>
                          );
                        })}
                    </div>
                  </>
                ) : (
                  <div style={{ fontSize: 12, color: '#4d3824' }}>
                    {CROPS[selectedPlot.cropId!]?.name} — ready in{' '}
                    <strong>{formatCountdown((selectedPlot.maturesAt ?? now) - now)}</strong>
                  </div>
                )}
              </div>
            )}
          </aside>

          {/* BOTTOM CARVED-TIMBER GAME DOCK */}
          <nav className="hud-dock">
            <button
              className={`dock-slot ${!forgeOpen && !buildMenuOpen && !courtOpen && !wildsOpen && !delvesOpen && !worldOpen && !armyOpen && !conquestOpen ? 'active' : ''}`}
              title="Homeland Estate"
              onClick={() => {
                setForgeOpen(false);
                setBuildMenuOpen(false);
                setCourtOpen(false);
                setWildsOpen(false);
                setDelvesOpen(false);
                setWorldOpen(false);
                setArmyOpen(false);
                setConquestOpen(false);
              }}
            >
              <img src="/assets/icons/ui_estate.png" alt="Estate" />
              {totalReadyHarvests > 0 ? (
                <span className="dock-badge" title="Ready harvests">{totalReadyHarvests}</span>
              ) : (!state.hearth.lit || state.hearth.fuel < 25 || state.sickVillagers > 0 || state.buildings.some((b) => b.damaged)) && (
                <span className="dock-badge" title="Estate needs attention">!</span>
              )}
            </button>

            <button
              className={`dock-slot ${buildMenuOpen || placingItem ? 'active' : ''}`}
              title="Build Menu — Construct Buildings, Plots, Orchards & Livestock"
              onClick={() => {
                setForgeOpen(false);
                setCourtOpen(false);
                setWildsOpen(false);
                setDelvesOpen(false);
                setWorldOpen(false);
                setArmyOpen(false);
                setConquestOpen(false);
                setInspectedStat(null);
                clearSelection();
                setBuildMenuOpen((o) => !o);
              }}
            >
              <img src="/assets/icons/ui_build.png" alt="Build" />
              {activeBuilds.length > 0 && (
                <span className="dock-dot-active" title="Construction in progress" />
              )}
            </button>

            <button
              className={`dock-slot ${forgeOpen ? 'active' : ''}`}
              title="Master's Forge — Interactive Blacksmithing"
              onClick={() => {
                setBuildMenuOpen(false);
                setCourtOpen(false);
                setWildsOpen(false);
                setDelvesOpen(false);
                setWorldOpen(false);
                setArmyOpen(false);
                setConquestOpen(false);
                setInspectedStat(null);
                setForgeTargetBuildId(null);
                setForgeOpen((o) => !o);
              }}
            >
              <img src="/assets/icons/ui_forge.png" alt="Forge" />
              {(state.storedBeams ?? 0) > 0 && activeBuilds.length > 0 && (
                <span className="dock-badge" title="Stockpiled beams ready to speed up builds">
                  {state.storedBeams}
                </span>
              )}
            </button>

            <button
              className={`dock-slot ${courtOpen ? 'active' : ''}`}
              title="Royal Tavern & Kitchen — Dice & Artisanal Brewing"
              onClick={() => {
                setBuildMenuOpen(false);
                setForgeOpen(false);
                setWildsOpen(false);
                setDelvesOpen(false);
                setWorldOpen(false);
                setArmyOpen(false);
                setConquestOpen(false);
                setInspectedStat(null);
                setUnclaimedCrafted(0);
                setCourtOpen((o) => !o);
              }}
            >
              <img src="/assets/icons/ui_court.png" alt="Court" />
              {unclaimedCrafted > 0 ? (
                <span className="dock-badge">{unclaimedCrafted}</span>
              ) : (
                activeCrafting.length > 0 && <span className="dock-dot-active" title="Crafting in progress" />
              )}
            </button>

            <button
              className={`dock-slot ${wildsOpen ? 'active' : ''}`}
              title="The Wilds — River Fishing Weir & Forest Hunt"
              onClick={() => {
                setBuildMenuOpen(false);
                setForgeOpen(false);
                setCourtOpen(false);
                setDelvesOpen(false);
                setWorldOpen(false);
                setArmyOpen(false);
                setConquestOpen(false);
                setInspectedStat(null);
                setWildsOpen((o) => !o);
              }}
            >
              <img src="/assets/icons/ui_wilds.png" alt="Wilds" />
              {((state.fishingGear?.worms ?? 0) + (state.fishingGear?.lures ?? 0) > 0 || (state.huntingGear?.arrows ?? 0) > 0) && (
                <span className="dock-dot-active" title="Bait or arrows ready in the Wilds" />
              )}
            </button>

            <button
              className={`dock-slot ${delvesOpen ? 'active' : ''}`}
              title="Warband Heroes & Forged Armory"
              onClick={() => {
                setBuildMenuOpen(false);
                setForgeOpen(false);
                setCourtOpen(false);
                setWildsOpen(false);
                setWorldOpen(false);
                setArmyOpen(false);
                setConquestOpen(false);
                setInspectedStat(null);
                setDelvesOpen((o) => !o);
              }}
            >
              <img src="/assets/icons/ui_delves.png" alt="Warband" />
              {(state.heroes ?? []).some((h) => h.hp < h.maxHp) ? (
                <span className="dock-badge" title="Injured hero in Warband">!</span>
              ) : (state.inventory ?? []).length > 0 && (
                <span className="dock-dot-active" title="Forged gear in Armory" />
              )}
            </button>
            <button
              className={`dock-slot ${worldOpen ? 'active' : ''}`}
              title="Frontier Map, Expeditions & Rare Delves"
              onClick={() => {
                setBuildMenuOpen(false);
                setForgeOpen(false);
                setCourtOpen(false);
                setWildsOpen(false);
                setDelvesOpen(false);
                setArmyOpen(false);
                setConquestOpen(false);
                setInspectedStat(null);
                setWorldInitialView('map');
                setWorldOpen((o) => !o);
              }}
            >
              <img src="/assets/icons/ui_world.png" alt="World" />
              {((state.pendingRaids ?? []).some((r) => !r.resolved) ||
                (state.expeditions ?? []).some((e) => now >= e.endsAt)) ? (
                <span className="dock-badge">!</span>
              ) : (
                (state.expeditions ?? []).length > 0 && (
                  <span className="dock-dot-active" title="Expedition underway" />
                )
              )}
            </button>
            <button
              className={`dock-slot ${armyOpen ? 'active' : ''}`}
              title="Royal Barracks, 6-Class Army, Training Grounds & Infirmary"
              onClick={() => {
                setBuildMenuOpen(false);
                setForgeOpen(false);
                setCourtOpen(false);
                setWildsOpen(false);
                setDelvesOpen(false);
                setWorldOpen(false);
                setConquestOpen(false);
                setInspectedStat(null);
                setArmyOpen((o) => !o);
              }}
            >
              <img src="/assets/icons/ui_war.png" alt="Army & Barracks" />
              {(state.army && getTotalWoundedSoldiers(state.army) > 0) ? (
                <span className="dock-badge" title="Wounded soldiers need Infirmary treatment">!</span>
              ) : ((state.army?.recruitQueue?.length ?? 0) > 0 || state.army?.tierResearch) && (
                <span className="dock-dot-active" title="Troops training" />
              )}
            </button>
            <button
              className={`dock-slot ${conquestOpen ? 'active' : ''}`}
              title="Conquest & Multi-City Empire"
              onClick={() => {
                setBuildMenuOpen(false);
                setForgeOpen(false);
                setCourtOpen(false);
                setWildsOpen(false);
                setDelvesOpen(false);
                setWorldOpen(false);
                setArmyOpen(false);
                setInspectedStat(null);
                setConquestOpen((o) => !o);
              }}
            >
              <img src="/assets/icons/ui_codex.png" alt="Conquest" />
              {(state.conquest?.activeBigWar ||
                state.conquest?.territories.some((t) => t.status === 'ruins' && !t.ruinsClearJob)) ? (
                <span className="dock-badge" title="Action required on Conquest map">!</span>
              ) : (
                (state.conquest?.activeConquestWar ||
                  state.conquest?.activeScoutMission ||
                  state.conquest?.territories.some((t) => t.status === 'ruins' && t.ruinsClearJob)) && (
                  <span
                    className="dock-dot-active"
                    title={
                      state.conquest?.activeConquestWar
                        ? 'Conquest war underway'
                        : state.conquest?.activeScoutMission
                          ? 'Scout mission active'
                          : 'Ruins being cleared'
                    }
                  />
                )
              )}
            </button>
          </nav>

          {/* Non-Modal Left Build Drawer */}
          {buildMenuOpen && (
            <BuildMenu
              state={state}
              onSelectPlace={(item) => {
                setBuildMenuOpen(false);
                clearSelection();
                setPlacingItem(item);
              }}
              onClose={() => setBuildMenuOpen(false)}
            />
          )}

          {/* Animated Tavern Dice & Kitchen */}
          {courtOpen && (
            <RoyalCourt
              state={state}
              now={now}
              onDiceSettle={(goldDelta) => {
                dispatch({ type: 'TAVERN_DICE_SETTLE', goldDelta });
                notify({
                  title: goldDelta > 0 ? 'Tavern Dice Won!' : 'House Won the Roll',
                  icon: '/assets/icons/res_gold.png',
                  tone: goldDelta > 0 ? 'gold' : 'warn',
                  deltas: [{ resource: 'gold', amount: goldDelta }],
                });
              }}
              onStartCraft={(recipeId) => {
                dispatch({ type: 'START_CRAFT_ARTISANAL', recipeId, now: Date.now() });
                const rec = ARTISANAL_RECIPES[recipeId];
                notify({
                  title: `Brewing ${rec.name}`,
                  subtitle: `Ready in ${rec.craftSeconds}s`,
                  icon: '/assets/icons/res_food.png',
                  tone: 'good',
                });
              }}
              onClaimCraft={(jobId, recipeId) => {
                dispatch({ type: 'CLAIM_CRAFT_ARTISANAL', jobId, now: Date.now() });
                const rec = ARTISANAL_RECIPES[recipeId];
                notify({
                  title: `Collected ${rec.name}!`,
                  subtitle: 'Stored in Tavern Pantry (trade at Caravan)',
                  icon: '/assets/icons/ui_court.png',
                  tone: 'good',
                });
              }}
              onClose={() => setCourtOpen(false)}
            />
          )}

          {/* Living World Petitioner Event Modal (triggered by clicking the Messenger NPC at your Keep!) */}
          {petitionOpen && state.activePetitioner && (
            <PetitionModal
              state={state}
              encounterIdx={state.activePetitioner.encounterIdx}
              onResolve={(payload) => {
                dispatch({
                  type: 'RESOLVE_COURT_OUTCOME',
                  resourceDelta: payload.resourceDelta,
                  moraleDelta: payload.moraleDelta,
                  awardItem: payload.awardItem,
                  removeItemId: payload.removeItemId,
                  now: Date.now(),
                });
                setPetitionOpen(false);
                const deltas: NotificationDelta[] = [];
                if (payload.resourceDelta) {
                  for (const [k, v] of Object.entries(payload.resourceDelta)) {
                    if (v) deltas.push({ resource: k as ResourceKey, amount: v });
                  }
                }
                if (payload.moraleDelta) {
                  deltas.push({
                    icon: '/assets/icons/res_morale.png',
                    amount: payload.moraleDelta,
                    label: 'Morale',
                  });
                }
                notify({
                  title: payload.resultTitle,
                  subtitle: payload.resultSubtitle,
                  icon: payload.awardItem ? '/assets/icons/ui_forge.png' : '/assets/icons/ui_court.png',
                  tone: payload.resultTone ?? 'gold',
                  deltas,
                });
              }}
              onClose={() => setPetitionOpen(false)}
            />
          )}

          {/* Living World Settler Arrivals Event Modal (triggered by clicking the wandering Settler!) */}
          {settlerOpen && state.activeSettler && (
            <SettlerModal
              state={state}
              settler={state.activeSettler}
              onResolve={(action) => {
                const active = state.activeSettler!;
                const family = SETTLER_FAMILIES[active.familyIdx % SETTLER_FAMILIES.length];
                const openBeds = Math.max(0, getPopulationCap(state.buildings) - state.population);
                const joined = Math.min(openBeds, active.settlersCount);
                dispatch({
                  type: 'RESOLVE_SETTLER_ARRIVAL',
                  action,
                  now: Date.now(),
                });
                setSettlerOpen(false);
                if (action === 'decline') {
                  notify({
                    title: `${family.name} Departed`,
                    subtitle: 'You turned the travelers away politely',
                    icon: '/assets/icons/ui_estate.png',
                    tone: 'warn',
                  });
                  return;
                }
                const keep = state.buildings.find((b) => b.type === 'keep');
                if (keep) {
                  pushEffect({
                    kind: 'level_up',
                    gridX: keep.gridX,
                    gridY: keep.gridY,
                    label: joined > 0 ? `+${joined} Settlers!` : 'Settlers Welcomed!',
                  });
                }
                const deltas: NotificationDelta[] = [];
                const gift = action === 'feast' ? family.feastGift : family.welcomeGift;
                if (action === 'feast') {
                  for (const [k, v] of Object.entries(family.feastCost)) {
                    if (v) deltas.push({ resource: k as ResourceKey, amount: -v });
                  }
                }
                for (const [k, v] of Object.entries(gift)) {
                  if (v) deltas.push({ resource: k as ResourceKey, amount: v });
                }
                deltas.push({
                  icon: '/assets/icons/res_morale.png',
                  amount: action === 'feast' ? 6 : 2,
                  label: 'Morale',
                });
                notify({
                  title:
                    joined > 0
                      ? `${family.name} Joined (+${joined} Villagers)`
                      : `Welcomed ${family.name}`,
                  subtitle:
                    action === 'feast'
                      ? 'A warm feast lifted spirits across Dvarholm'
                      : 'Settled into the valley with an arrival gift',
                  icon: '/assets/icons/ui_estate.png',
                  tone: action === 'feast' ? 'epic' : 'good',
                  deltas,
                });
              }}
              onClose={() => setSettlerOpen(false)}
            />
          )}

          {/* Living World Merchant Caravan Modal (triggered by clicking the Caravan Wagon on the road!) */}
          {caravanOpen && state.activeCaravan && (
            <CaravanModal
              state={state}
              caravan={state.activeCaravan}
              now={now}
              refusedKeys={
                caravanRefused.visitId === state.activeCaravan.id ? caravanRefused.keys : []
              }
              onRefuseItem={(itemKey) => {
                const visitId = state.activeCaravan?.id ?? '';
                setCaravanRefused((prev) =>
                  prev.visitId === visitId
                    ? { visitId, keys: [...prev.keys, itemKey] }
                    : { visitId, keys: [itemKey] },
                );
                notify({
                  title: 'Merchant Lost Patience',
                  subtitle: 'Refused this item for the rest of the visit',
                  icon: '/assets/icons/res_gold.png',
                  tone: 'warn',
                });
              }}
              onHaggleSell={(kind, id, multiplier, name, payout) => {
                dispatch({ type: 'HAGGLE_SELL', kind, id, multiplier });
                notify({
                  title: `Sold ${name}`,
                  subtitle: `Bartered at ${Math.round(multiplier * 100)}% price`,
                  icon: '/assets/icons/res_gold.png',
                  tone: 'gold',
                  deltas: [{ resource: 'gold', amount: payout }],
                });
              }}
              onBuyOffer={(offer) => {
                dispatch({ type: 'BUY_CARAVAN_OFFER', offerId: offer.id });
                const icon =
                  offer.kind === 'resource' && offer.resource
                    ? RESOURCE_ICON_MAP[offer.resource]
                    : '/assets/icons/ui_wilds.png';
                const deltas: NotificationDelta[] = [
                  offer.kind === 'resource' && offer.resource
                    ? { resource: offer.resource, amount: offer.amount }
                    : { icon: '/assets/icons/ui_wilds.png', amount: offer.amount, label: offer.label },
                  { resource: 'gold', amount: -offer.priceGold },
                ];
                notify({
                  title: `Bought ${offer.label}`,
                  icon,
                  tone: 'good',
                  deltas,
                });
              }}
              onClose={() => setCaravanOpen(false)}
            />
          )}

          {/* Reworked Interactive Wilds: Rod/Bait Fishing & Bow-Draw Forest Hunt (Supplies via Caravan only) */}
          {wildsOpen && (
            <WildsActivity
              state={state}
              season={seasonInfo.season}
              onUpgradeRod={() => {
                const nextLv = (state.fishingGear?.rodLevel ?? 1) + 1;
                dispatch({ type: 'UPGRADE_FISHING_ROD' });
                notify({
                  title: `Fishing Rod Upgraded!`,
                  subtitle: `Now Level ${nextLv} — wider net & higher yield`,
                  icon: '/assets/icons/ui_wilds.png',
                  tone: 'epic',
                });
              }}
              onConsumeBait={(kind) => dispatch({ type: 'CONSUME_BAIT', kind })}
              onUpgradeBow={() => {
                const nextLv = (state.huntingGear?.bowLevel ?? 1) + 1;
                dispatch({ type: 'UPGRADE_HUNTING_BOW' });
                notify({
                  title: `Hunting Bow Upgraded!`,
                  subtitle: `Now Level ${nextLv} — faster draw & bonus crits`,
                  icon: '/assets/icons/ui_wilds.png',
                  tone: 'epic',
                });
              }}
              onConsumeArrow={() => dispatch({ type: 'CONSUME_ARROW' })}
              onClaimCatch={(resource, amount, bonusGold, trophyName) => {
                dispatch({ type: 'CLAIM_WILDS_CATCH', resource, amount, bonusGold, trophyName });
                const deltas: NotificationDelta[] = [{ resource, amount }];
                if (bonusGold > 0) deltas.push({ resource: 'gold', amount: bonusGold });
                notify({
                  title: trophyName ? `Trophy: ${trophyName}!` : 'Wilds Haul Claimed!',
                  icon: '/assets/icons/ui_wilds.png',
                  tone: trophyName ? 'epic' : 'good',
                  deltas,
                });
              }}
              onClose={() => setWildsOpen(false)}
            />
          )}

          {/* Interactive Multi-Step Master's Forge Workshop */}
          {forgeOpen && (
            <MastersForge
              state={state}
              initialTargetBuildId={forgeTargetBuildId}
              onCompleteForge={(bp, score, quench, targetBuildingId) => {
                dispatch({
                  type: 'COMPLETE_FORGE',
                  blueprintId: bp.id,
                  score,
                  quench,
                  targetBuildingId,
                  now: Date.now(),
                });
                const isBeam = bp.category === 'beam';
                notify({
                  title: isBeam
                    ? targetBuildingId
                      ? 'Beams Delivered!'
                      : 'Beams Stockpiled!'
                    : `Forged ${bp.name}!`,
                  subtitle: isBeam
                    ? targetBuildingId
                      ? 'Construction timer shaved!'
                      : 'Saved in yard for your next build'
                    : score >= 82
                      ? 'Masterwork Quality!'
                      : `Smithing Score ${score}%`,
                  icon: isBeam ? '/assets/icons/bp_beams.png' : '/assets/icons/ui_forge.png',
                  tone: score >= 82 ? 'epic' : 'gold',
                });
                if (bp.category === 'beam' && targetBuildingId) {
                  const target = state.buildings.find((b) => b.id === targetBuildingId);
                  if (target) {
                    pushEffect({
                      kind: 'speedup',
                      gridX: target.gridX,
                      gridY: target.gridY,
                      label: 'Beams Delivered!',
                    });
                  }
                }
              }}
              onClose={() => setForgeOpen(false)}
            />
          )}

          {/* Phase 3: Warband Roster & Forged Armory */}
          {delvesOpen && (
            <DelvesModal
              state={state}
              now={now}
              onRecruitHero={(heroDefId) => {
                const def = HERO_DEFS[heroDefId];
                dispatch({ type: 'RECRUIT_HERO', heroDefId });
                if (def) {
                  notify({
                    title: `${def.name} Recruited!`,
                    subtitle: `${def.role} joined your Warband`,
                    icon: '/assets/icons/ui_delves.png',
                    tone: 'epic',
                  });
                }
              }}
              onRecruitCandidate={(candidateId) => {
                const cand = (state.recruitPool ?? []).find((c) => c.id === candidateId);
                dispatch({ type: 'RECRUIT_CANDIDATE', candidateId });
                if (cand) {
                  notify({
                    title: `${cand.customName} Recruited!`,
                    subtitle: `Joined your Warband at Lv.${cand.level}`,
                    icon: '/assets/icons/ui_delves.png',
                    tone: 'epic',
                  });
                }
              }}
              onHealHero={(heroId) => {
                dispatch({ type: 'HEAL_HERO', heroId });
                notify({
                  title: 'Hero Healed!',
                  subtitle: 'Restored to full vitality',
                  icon: '/assets/icons/res_herbs.png',
                  tone: 'good',
                });
              }}
              onEquipItem={(heroId, itemId) => {
                dispatch({ type: 'EQUIP_ITEM', heroId, itemId });
                showToast('Gear equipped!', '/assets/icons/ui_delves.png', 'good');
              }}
              onUnequipItem={(heroId, slot) => {
                dispatch({ type: 'UNEQUIP_ITEM', heroId, slot });
                showToast('Returned item to Armory Rack', '/assets/icons/ui_forge.png', 'gold');
              }}
              onClose={() => setDelvesOpen(false)}
            />
          )}

          {/* Phase 3: Frontier Map, Expeditions, Rare Delves & On-Demand Active War */}
          {worldOpen && (
            <WorldMapModal
              state={state}
              now={now}
              initialView={worldInitialView}
              onStartExpedition={(offer, heroIds) => {
                dispatch({
                  type: 'START_EXPEDITION',
                  regionId: offer.id,
                  heroIds,
                  now: Date.now(),
                });
                notify({
                  title: `Dispatched: ${offer.name}`,
                  subtitle: `Caravan departed (${Math.round(offer.durationSeconds / 60)}m)`,
                  icon: '/assets/icons/ui_world.png',
                  tone: 'gold',
                  deltas: [{ resource: 'food', amount: -offer.foodCost }],
                });
              }}
              onClaimExpedition={(job) => {
                dispatch({ type: 'CLAIM_EXPEDITION', jobId: job.id, now: Date.now() });
                const deltas: NotificationDelta[] = [];
                for (const [k, v] of Object.entries(job.rewards)) {
                  if (v) deltas.push({ resource: k as ResourceKey, amount: v });
                }
                notify({
                  title: `${job.name} Spoils Claimed!`,
                  subtitle: `Party earned +${job.xpReward} Hero XP`,
                  icon: '/assets/icons/ui_world.png',
                  tone: 'epic',
                  deltas,
                });
              }}
              onStartDelve={(delve, heroIds) => {
                dispatch({ type: 'START_DELVE', delveId: delve.id, heroIds, now: Date.now() });
              }}
              onCompleteDelve={(delve, heroIds, victory, hpRemainingRatio) => {
                dispatch({
                  type: 'COMPLETE_DELVE',
                  delveId: delve.id,
                  heroIds,
                  victory,
                  hpRemainingRatio,
                  now: Date.now(),
                });
                const deltas: NotificationDelta[] = [];
                if (victory) {
                  for (const [k, v] of Object.entries(delve.rewards)) {
                    if (v) deltas.push({ resource: k as ResourceKey, amount: v });
                  }
                }
                notify({
                  title: victory ? `${delve.name} Cleared!` : `${delve.name} Retreat`,
                  subtitle: victory
                    ? `Raid squad earned +${delve.xpReward} XP`
                    : 'Squad gained battle experience',
                  icon: '/assets/icons/ui_delves.png',
                  tone: victory ? 'epic' : 'warn',
                  deltas,
                });
              }}
              onScoutRaid={(raidId) => {
                dispatch({ type: 'SCOUT_RAID', raidId });
                notify({
                  title: 'Enemy Warband Scouted!',
                  subtitle: 'Exact Bandit Strength revealed',
                  icon: '/assets/icons/ui_world.png',
                  tone: 'gold',
                  deltas: [
                    { resource: 'gold', amount: -15 },
                    { resource: 'food', amount: -5 },
                  ],
                });
              }}
              onEngageRaid={(raidId, heroIds) => {
                dispatch({ type: 'ENGAGE_RAID', raidId, heroIds, now: Date.now() });
                notify({
                  title: 'Battle Joined at the Gates!',
                  subtitle: 'Watch the war unfold in your city or War view',
                  icon: '/assets/icons/ui_world.png',
                  tone: 'warn',
                });
              }}
              onDismissRaidReport={() => dispatch({ type: 'DISMISS_RAID_REPORT' })}
              onClose={() => setWorldOpen(false)}
            />
          )}

          {/* Milestone 1: Royal Barracks, 6-Class × 5-Tier Army, Training Grounds & Infirmary */}
          {armyOpen && (
            <ArmyModal
              state={state}
              now={now}
              onRecruit={(soldierClass, tier, count) => {
                dispatch({ type: 'RECRUIT_SOLDIERS', soldierClass, tier, count, now: Date.now() });
                notify({
                  title: `Recruiting ×${count} Tier ${tier} ${soldierClass}`,
                  icon: '/assets/icons/ui_war.png',
                  tone: 'gold',
                });
              }}
              onStartResearch={(soldierClass) => {
                dispatch({ type: 'START_SOLDIER_RESEARCH', soldierClass, now: Date.now() });
                notify({
                  title: `Soldier Tier Research Started`,
                  subtitle: `Training Grounds drilling ${soldierClass}`,
                  icon: '/assets/icons/ui_war.png',
                  tone: 'epic',
                });
              }}
              onHoldAttraction={() => {
                dispatch({ type: 'HOLD_ARMY_ATTRACTION', now: Date.now() });
                showToast('Garrison Games held! (+18% Army Morale)', '/assets/icons/ui_war.png', 'good');
              }}
              onTreatWounded={() => {
                dispatch({ type: 'TREAT_WOUNDED_SOLDIERS', now: Date.now() });
                showToast('Field Infirmary treated wounded soldiers!', '/assets/icons/res_herbs.png', 'good');
              }}
              onClose={() => setArmyOpen(false)}
            />
          )}
          {/* Big Left-Side Live Siege Battle Command Panel */}
          {siegeView && siegeTerritory && (
            <SiegeWarPanel
              state={state}
              territoryId={siegeView.territoryId}
              isAttacking={siegeView.isAttacking}
              now={now}
              onOpenMap={() => setConquestOpen(true)}
              onReturnToCity={() => setSiegeView(null)}
            />
          )}

          {/* Big Left-Side Live Ruins Restoration Panel */}
          {ruinsViewId && ruinsTerritory && (
            <RuinsPanel
              state={state}
              territoryId={ruinsViewId}
              now={now}
              onSetWorkers={(territoryId, count) => {
                dispatch({
                  type: 'SET_RUIN_CLEARERS',
                  territoryId,
                  villagersCount: count,
                  now: Date.now(),
                });
              }}
              onReturn={() => setRuinsViewId(null)}
            />
          )}

          {/* On-Screen Villager Transfer Button (stays in HUD layer like top-left notifications!) */}
          {!siegeView && !ruinsViewId && state.conquest && Object.keys(state.conquest.cities).length >= 2 && (
            <button
              className="parchment-btn transfer-float-btn"
              onClick={() => setTransferOpen(true)}
            >
              Transfer Villagers
            </button>
          )}

          {bigWarModalOpen && state.conquest?.activeBigWar && (
            <IncomingBigWarModal
              state={state}
              now={now}
              onStartNow={() => {
                const targetId = state.conquest!.activeBigWar!.targetCityId;
                dispatch({ type: 'START_BIG_WAR_NOW', now: Date.now() });
                setBigWarModalOpen(false);
                setSiegeView({ territoryId: targetId, isAttacking: false });
              }}
              onWatchBattle={(cityId) => {
                setBigWarModalOpen(false);
                setSiegeView({ territoryId: cityId, isAttacking: false });
              }}
              onClose={() => setBigWarModalOpen(false)}
            />
          )}

          {transferOpen && (
            <CityTransferPanel
              state={state}
              onTransfer={(fromCityId, toCityId, count) => {
                dispatch({ type: 'TRANSFER_VILLAGERS', fromCityId, toCityId, count });
                showToast(`Transferred ${count} villagers!`, '/assets/icons/ui_estate.png', 'good');
              }}
              onClose={() => setTransferOpen(false)}
            />
          )}

          {/* Centered Post-War Chronicle Result Modal */}
          {warResultReport && (
            <div className="forge-overlay" onClick={() => setWarResultReport(null)}>
              <div className="war-result-modal" onClick={(e) => e.stopPropagation()}>
                <WarChronicleView report={warResultReport} inModal />
                <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 10 }}>
                  <button
                    className="parchment-btn gold"
                    style={{ fontSize: 12, padding: '7px 18px' }}
                    onClick={() => setWarResultReport(null)}
                  >
                    Close Report
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Conquest & Multi-City Switcher */}
          {conquestOpen && (
            <ConquestModal
              state={state}
              now={now}
              onSendScout={(targetTerritoryId) => {
                const tName = state.conquest?.territories.find((t) => t.id === targetTerritoryId)?.name ?? 'Kingdom';
                dispatch({
                  type: 'SEND_CONQUEST_SCOUT',
                  targetTerritoryId,
                  now: Date.now(),
                });
                notify({
                  title: 'Scouts Dispatched!',
                  subtitle: `En route to ${tName} to uncover garrison intel`,
                  icon: '/assets/icons/ui_codex.png',
                  tone: 'gold',
                });
              }}
              onLaunchWar={(targetTerritoryId, sentSoldiers) => {
                dispatch({
                  type: 'LAUNCH_CONQUEST_WAR',
                  targetTerritoryId,
                  sentSoldiers,
                  now: Date.now(),
                });
                notify({
                  title: 'Conquest War Launched!',
                  subtitle: 'Your army is marching',
                  icon: '/assets/icons/ui_war.png',
                  tone: 'warn',
                });
              }}
              onOpenRuins={(territoryId) => {
                setConquestOpen(false);
                setSiegeView(null);
                setRuinsViewId(territoryId);
              }}
              onOpenBigWar={() => {
                setConquestOpen(false);
                setBigWarModalOpen(true);
              }}
              onSwitchCity={(territoryId) => {
                clearSelection();
                setSiegeView(null);
                setRuinsViewId(null);
                setConquestOpen(false);
                dispatch({ type: 'SWITCH_CITY', territoryId });
                const cityName = state.conquest?.cities[territoryId]?.name ?? 'City';
                showToast(`Entered ${cityName}`, '/assets/icons/ui_estate.png', 'gold');
              }}
              onWatchBattle={(territoryId, isAttacking) => {
                setConquestOpen(false);
                setRuinsViewId(null);
                setSiegeView({ territoryId, isAttacking });
              }}
              onClose={() => setConquestOpen(false)}
            />
          )}
        </>
      )}
    </div>
  );
}
