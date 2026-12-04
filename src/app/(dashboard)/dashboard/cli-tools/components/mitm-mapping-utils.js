const FORBIDDEN_SLOT_KEYS = new Set(["__proto__", "constructor", "prototype"]);

export function isValidSlotAlias(alias) {
  if (typeof alias !== "string") return false;
  const trimmed = alias.trim();
  return Boolean(trimmed) && !FORBIDDEN_SLOT_KEYS.has(trimmed);
}

export function mergeSlotMapping(mappings, alias, target) {
  if (!isValidSlotAlias(alias)) return null;
  const safeBase = mappings && typeof mappings === "object" ? { ...mappings } : {};
  safeBase[alias.trim()] = typeof target === "string" ? target : String(target ?? "");
  return safeBase;
}

export async function putMappings(tool, mappings) {
  const res = await fetch("/api/cli-tools/antigravity-mitm/alias", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tool, mappings }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data?.error || `Không thể lưu ánh xạ (${res.status})`);
  }
}

export function createMappingSyncController({
  toolId,
  initialMappings = {},
  fetchAliases,
  putAliases = putMappings,
  setCache = null,
  onStateChange = null,
  onSavedNotice = null,
  onSaveError = null,
} = {}) {
  const initialCopy =
    initialMappings && typeof initialMappings === "object" ? { ...initialMappings } : {};
  let ready = false;
  let loadError = null;
  let saveError = null;
  let confirmedMappings = initialCopy;
  let draftMappings = initialCopy;
  let pendingSaves = 0;
  let saveVersion = 0;
  let saveQueue = Promise.resolve();

  const stateListeners = new Set();
  const savedListeners = new Set();
  if (typeof onStateChange === "function") stateListeners.add(onStateChange);
  if (typeof onSavedNotice === "function") savedListeners.add(onSavedNotice);

  const getState = () => ({
    ready,
    loadError,
    saveError,
    pending: pendingSaves > 0,
    mappings: draftMappings,
    savedMappings: confirmedMappings,
  });

  const emit = () => {
    const snapshot = getState();
    stateListeners.forEach((listener) => listener(snapshot));
  };

  const emitSavedNotice = () => {
    savedListeners.forEach((listener) => listener());
  };

  const subscribe = ({ onStateChange: nextStateListener, onSavedNotice: nextSavedListener } = {}) => {
    if (typeof nextStateListener === "function") stateListeners.add(nextStateListener);
    if (typeof nextSavedListener === "function") savedListeners.add(nextSavedListener);
    return () => {
      if (typeof nextStateListener === "function") stateListeners.delete(nextStateListener);
      if (typeof nextSavedListener === "function") savedListeners.delete(nextSavedListener);
    };
  };

  const setDraftSlot = (alias, value) => {
    const updated = mergeSlotMapping(draftMappings, alias, value);
    if (!updated) return draftMappings;
    draftMappings = updated;
    emit();
    return draftMappings;
  };

  const saveMappings = (nextMappings, { requireReady = false } = {}) => {
    if (requireReady && !ready) {
      return Promise.resolve(false);
    }
    const payload = nextMappings && typeof nextMappings === "object" ? { ...nextMappings } : {};
    const version = ++saveVersion;
    draftMappings = payload;
    saveError = null;
    pendingSaves += 1;
    emit();

    const task = saveQueue.then(async () => {
      try {
        await putAliases(toolId, payload);
        confirmedMappings = payload;
        setCache?.({ aliases: payload });
        if (version === saveVersion) {
          draftMappings = payload;
          saveError = null;
          emitSavedNotice();
        }
        return true;
      } catch (error) {
        if (version === saveVersion) {
          draftMappings = confirmedMappings;
          saveError = error?.message || "Không thể lưu ánh xạ";
          onSaveError?.(saveError);
        }
        return false;
      } finally {
        pendingSaves -= 1;
        emit();
      }
    });

    saveQueue = task;
    return task;
  };

  const load = async ({ force = false, allowBackfill = false, defaultModels = [] } = {}) => {
    if (pendingSaves > 0) return false;
    const version = saveVersion;
    try {
      const data = await fetchAliases({ force });
      if (version !== saveVersion || pendingSaves > 0) return false;
      if (!data?.aliases || typeof data.aliases !== "object") {
        throw new Error("Dữ liệu ánh xạ không hợp lệ");
      }

      const serverAliases = { ...data.aliases };
      confirmedMappings = serverAliases;
      ready = true;
      loadError = null;

      if (allowBackfill && toolId === "antigravity" && Object.keys(serverAliases).length >= 20) {
        const values = Object.values(serverAliases).filter(Boolean);
        const allSameCombo =
          values.length > 0 && values.every((v) => v === values[0] && !v.startsWith("ag/"));
        const backfilledMappings = { ...serverAliases };
        let backfilled = false;

        defaultModels.forEach((m) => {
          if (!isValidSlotAlias(m?.alias) || m.defaultPassthrough || m.alias === "gemini-3.5-flash-lite") {
            return;
          }
          if (!backfilledMappings[m.alias]) {
            backfilledMappings[m.alias] = allSameCombo ? values[0] : `ag/${m.alias}`;
            backfilled = true;
          }
        });

        if (backfilled) {
          draftMappings = backfilledMappings;
          emit();
          void saveMappings(backfilledMappings);
          return true;
        }
      }

      draftMappings = serverAliases;
      emit();
      return true;
    } catch (error) {
      if (!ready) {
        loadError = error?.message || "Không thể tải ánh xạ đã lưu";
        emit();
      }
      return false;
    }
  };

  const saveSlot = (alias, targetValue, { rejectWhilePending = false, requireReady = true } = {}) => {
    if (requireReady && !ready) return Promise.resolve(false);
    if (rejectWhilePending && pendingSaves > 0) return Promise.resolve(false);
    const base = rejectWhilePending ? confirmedMappings : draftMappings;
    const next = mergeSlotMapping(base, alias, targetValue);
    if (!next) return Promise.resolve(false);
    return saveMappings(next, { requireReady });
  };

  const updateMappings = (updater, options) => {
    const next = typeof updater === "function" ? updater(draftMappings) : null;
    if (!next || typeof next !== "object") return Promise.resolve(false);
    return saveMappings(next, options);
  };

  const flush = () => saveQueue;

  return {
    getState,
    subscribe,
    setDraftSlot,
    load,
    saveMappings,
    saveSlot,
    updateMappings,
    flush,
  };
}
