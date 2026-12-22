import React, {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AppState, Platform } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import * as Notifications from 'expo-notifications';
import * as ScreenCapture from 'expo-screen-capture';

import {
  ACTION_MARK_DONE,
  actionFromResponse,
  snoozeUntil,
  taskIdFromNotificationData,
  type ReminderAction,
} from '../core/reminders';
import { parseDate } from '../core/dates';
import type {
  ChecklistItem,
  Settings,
  Task,
  TaskDraft,
  VaultItem,
  VaultItemDraft,
  VaultSnapshot,
} from '../types/models';
import { DEFAULT_SETTINGS } from '../types/models';
import { normalizeRecurrence, nextOccurrenceAfter } from '../core/recurrence';
import {
  clampLeadMinutes,
  clampStepWait,
  formatWaitMinutes,
  getTaskSteps,
  nextIncompleteStepIndex,
} from '../core/taskSchedule';
import { sanitizeSettings } from '../core/backup';
import { IS_WEB } from '../platform';
import { newId } from '../security/crypto';
import {
  AuthError,
  authService,
  getBiometricCapabilities,
  type BiometricCapabilities,
} from '../security/authService';
import {
  createEncryptedDatabase,
  type EncryptedDatabase,
} from '../data/database';
import { VaultRepository, type LoadedVault } from '../data/repository';
import {
  decryptBackup,
  exportEncryptedBackup,
  pickBackupFileText,
  type ExportResult,
} from '../services/backupService';
import {
  getExactAlarmStatus,
  getNotificationPermissionState,
  queueReminderSync,
  requestExactAlarmPermission,
  requestNotificationPermissions,
  type NotificationPermissionState,
} from '../services/reminderService';

export type VaultStatus = 'booting' | 'setup' | 'locked' | 'unlocked';

export type UnlockResult =
  | { ok: true }
  | {
      ok: false;
      code: string;
      message: string;
      retryAfterMs?: number;
      attemptsRemaining?: number;
    };

export interface ToastMessage {
  id: number;
  message: string;
  tone: 'default' | 'success' | 'danger';
}

export interface ClipboardNotice {
  label: string;
  clearsAt: number;
}

export type RestorePickResult =
  | { status: 'cancelled' }
  | { status: 'confirm'; snapshot: VaultSnapshot; fileName: string };

export interface AppContextValue {
  status: VaultStatus;
  tasks: Task[];
  checklistItems: ChecklistItem[];
  vaultItems: VaultItem[];
  settings: Settings;
  capabilities: BiometricCapabilities;
  biometricEnabled: boolean;
  notificationPermission: NotificationPermissionState;
  exactAlarmGranted: boolean | null;
  clipboardNotice: ClipboardNotice | null;
  toast: ToastMessage | null;

  completeSetup(pin: string): Promise<UnlockResult>;
  unlockWithPin(pin: string): Promise<UnlockResult>;
  unlockWithBiometrics(): Promise<UnlockResult>;
  lock(): void;

  saveTask(draft: TaskDraft, editingId?: string): Promise<string>;
  completeTask(taskId: string): Promise<Task | null>;
  completeStep(taskId: string, stepId: string): Promise<Task | null>;
  snoozeTask(taskId: string, action: 'SNOOZE_1H' | 'SNOOZE_TOMORROW'): Promise<void>;
  toggleChecklistItem(itemId: string): Promise<void>;
  deleteTask(taskId: string): Promise<void>;

  saveVaultItem(draft: VaultItemDraft, editingId?: string): Promise<string>;
  deleteVaultItem(id: string): Promise<void>;
  copySecret(text: string, label: string): Promise<void>;

  updateSettings(patch: Partial<Settings>): Promise<void>;
  setNotificationsEnabled(enabled: boolean): Promise<boolean>;
  enableBiometrics(): Promise<boolean>;
  disableBiometrics(): Promise<void>;
  changePin(currentPin: string, newPin: string): Promise<UnlockResult>;
  requestExactAlarms(): Promise<boolean | null>;

  exportBackup(passphrase: string): Promise<ExportResult>;
  pickRestoreBackup(passphrase: string): Promise<RestorePickResult>;
  applyRestore(snapshot: VaultSnapshot): Promise<void>;

  showToast(message: string, tone?: ToastMessage['tone']): void;
  dismissToast(): void;
}

const AppContext = createContext<AppContextValue | null>(null);

function failureFromError(error: unknown): Extract<UnlockResult, { ok: false }> {
  if (error instanceof AuthError) {
    return {
      ok: false,
      code: error.code,
      message: error.message,
      retryAfterMs: error.retryAfterMs,
      attemptsRemaining: error.attemptsRemaining,
    };
  }
  return {
    ok: false,
    code: 'UNKNOWN',
    message: error instanceof Error ? error.message : 'Something went wrong. Try again.',
  };
}

const CLIPBOARD_CLEAR_MS = 30_000;

export function AppProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<VaultStatus>('booting');
  const [tasks, setTasks] = useState<Task[]>([]);
  const [checklistItems, setChecklistItems] = useState<ChecklistItem[]>([]);
  const [vaultItems, setVaultItems] = useState<VaultItem[]>([]);
  const [settings, setSettings] = useState<Settings>({ ...DEFAULT_SETTINGS });
  const [capabilities, setCapabilities] = useState<BiometricCapabilities>({
    available: false,
    enrolled: false,
    types: [],
    label: 'Biometrics',
  });
  const [biometricEnabled, setBiometricEnabled] = useState(false);
  const [notificationPermission, setNotificationPermission] =
    useState<NotificationPermissionState>('unavailable');
  const [exactAlarmGranted, setExactAlarmGranted] = useState<boolean | null>(null);
  const [clipboardNotice, setClipboardNotice] = useState<ClipboardNotice | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [pendingAction, setPendingAction] = useState<{
    taskId: string;
    action: ReminderAction;
    notificationId: string;
  } | null>(null);

  const statusRef = useRef<VaultStatus>('booting');
  const tasksRef = useRef<Task[]>([]);
  const checklistRef = useRef<ChecklistItem[]>([]);
  const vaultRef = useRef<VaultItem[]>([]);
  const settingsRef = useRef<Settings>({ ...DEFAULT_SETTINGS });
  const repoRef = useRef<VaultRepository | null>(null);
  const dbRef = useRef<EncryptedDatabase | null>(null);
  const masterKeyRef = useRef<string | null>(null);
  const autoLockSuppressionRef = useRef(0);
  const clipboardTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  function setTasksState(next: Task[]): void {
    tasksRef.current = next;
    setTasks(next);
  }

  function setChecklistsState(next: ChecklistItem[]): void {
    checklistRef.current = next;
    setChecklistItems(next);
  }

  function setVaultState(next: VaultItem[]): void {
    vaultRef.current = next;
    setVaultItems(next);
  }

  function setSettingsState(next: Settings): void {
    settingsRef.current = next;
    setSettings(next);
  }

  function requireRepo(): VaultRepository {
    if (!repoRef.current || !masterKeyRef.current) throw new Error('Unlock Horizon to continue.');
    return repoRef.current;
  }

  function showToast(message: string, tone: ToastMessage['tone'] = 'default'): void {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    const id = Date.now() + Math.random();
    setToast({ id, message, tone });
    toastTimerRef.current = setTimeout(() => {
      setToast((current) => (current?.id === id ? null : current));
      toastTimerRef.current = null;
    }, 2800);
  }

  function dismissToast(): void {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = null;
    setToast(null);
  }

  function syncReminders(): void {
    if (statusRef.current !== 'unlocked') return;
    void queueReminderSync(tasksRef.current, settingsRef.current);
  }

  function lock(): void {
    masterKeyRef.current = null;
    repoRef.current = null;
    dbRef.current = null;
    tasksRef.current = [];
    checklistRef.current = [];
    vaultRef.current = [];
    settingsRef.current = { ...DEFAULT_SETTINGS };
    setTasks([]);
    setChecklistItems([]);
    setVaultItems([]);
    setSettings({ ...DEFAULT_SETTINGS });
    setClipboardNotice(null);
    setToast(null);
    statusRef.current = 'locked';
    setStatus('locked');
  }

  async function refreshMeta(): Promise<void> {
    try {
      const [caps, bioFlag, perm, exact] = await Promise.all([
        getBiometricCapabilities(),
        authService.getBiometricEnabled(),
        getNotificationPermissionState(),
        getExactAlarmStatus(),
      ]);
      setCapabilities(caps);
      setBiometricEnabled(bioFlag);
      setNotificationPermission(perm);
      setExactAlarmGranted(exact);
    } catch {
      // Metadata refresh is not critical to an unlocked session.
    }
  }

  async function afterUnlock(
    keyHex: string,
    currentTasks: Task[],
    currentSettings: Settings,
  ): Promise<void> {
    try {
      const [caps, bioFlag, initialPerm] = await Promise.all([
        getBiometricCapabilities(),
        authService.getBiometricEnabled(),
        getNotificationPermissionState(),
      ]);
      if (masterKeyRef.current !== keyHex) return;
      setCapabilities(caps);
      setBiometricEnabled(bioFlag);

      if (IS_WEB) {
        setNotificationPermission('unavailable');
        return;
      }

      let perm = initialPerm;
      let nextSettings = currentSettings;

      if (currentSettings.notificationsEnabled && perm === 'undetermined') {
        perm = await requestNotificationPermissions();
        if (perm === 'granted') {
          const exact = await requestExactAlarmPermission();
          setExactAlarmGranted(exact);
        }
        if (masterKeyRef.current !== keyHex) return;
      }

      setNotificationPermission(perm);
      setExactAlarmGranted(await getExactAlarmStatus());
      if (masterKeyRef.current !== keyHex) return;

      if (currentSettings.notificationsEnabled && perm !== 'granted') {
        nextSettings = { ...currentSettings, notificationsEnabled: false };
        await repoRef.current?.saveSettings(nextSettings);
        if (masterKeyRef.current !== keyHex) return;
        setSettingsState(nextSettings);
      }

      await queueReminderSync(currentTasks, nextSettings);
    } catch {
      // Reminder setup must never block access to the vault.
      if (masterKeyRef.current === keyHex) {
        void queueReminderSync(currentTasks, currentSettings);
      }
    }
  }

  async function activateSession(
    keyHex: string,
    options: { isNew: boolean; newSettings?: Settings },
  ): Promise<void> {
    let db: EncryptedDatabase | null = null;
    try {
      db = createEncryptedDatabase();
      await db.init();
      const repo = new VaultRepository(db, keyHex);
      const loaded = await repo.loadAll();

      let nextSettings = loaded.settings;
      if (options.isNew) {
        nextSettings = options.newSettings ?? {
          ...DEFAULT_SETTINGS,
          biometricEnabled: false,
          notificationsEnabled: !IS_WEB,
        };
        await repo.saveSettings(nextSettings);
      }
      if (IS_WEB) nextSettings = { ...nextSettings, notificationsEnabled: false };

      dbRef.current = db;
      repoRef.current = repo;
      masterKeyRef.current = keyHex;
      setTasksState(loaded.tasks);
      setChecklistsState(loaded.checklistItems);
      setVaultState(loaded.vaultItems);
      setSettingsState(nextSettings);
      statusRef.current = 'unlocked';
      setStatus('unlocked');

      await afterUnlock(keyHex, loaded.tasks, nextSettings);
    } catch (error) {
      masterKeyRef.current = null;
      repoRef.current = null;
      dbRef.current = null;
      throw error;
    }
  }

  // Boot: protect the screen, read only non-secret auth metadata, then show
  // either setup or the lock screen.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        if (!IS_WEB) {
          try {
            await ScreenCapture.preventScreenCaptureAsync('horizon');
            if (Platform.OS === 'ios') {
              await ScreenCapture.enableAppSwitcherProtectionAsync(0.7);
            }
          } catch {
            // The overlay still hides content if native protection is unavailable.
          }
        }
        const [exists, caps, bioFlag, perm, exact] = await Promise.all([
          authService.hasVault(),
          getBiometricCapabilities(),
          authService.getBiometricEnabled(),
          getNotificationPermissionState(),
          getExactAlarmStatus(),
        ]);
        if (cancelled) return;
        setCapabilities(caps);
        setBiometricEnabled(bioFlag);
        setNotificationPermission(perm);
        setExactAlarmGranted(exact);
        statusRef.current = exists ? 'locked' : 'setup';
        setStatus(exists ? 'locked' : 'setup');
      } catch {
        if (!cancelled) {
          statusRef.current = 'setup';
          setStatus('setup');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Automatic lock when the app moves to the background.
  useEffect(() => {
    let backgroundAt: number | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const clearTimer = () => {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
    };

    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'background') {
        if (statusRef.current !== 'unlocked' || autoLockSuppressionRef.current > 0) return;
        const timeoutMs = Math.max(0, settingsRef.current.autoLockSeconds) * 1000;
        if (timeoutMs <= 0) {
          backgroundAt = null;
          lock();
          return;
        }
        backgroundAt = Date.now();
        clearTimer();
        timer = setTimeout(() => {
          timer = null;
          if (statusRef.current === 'unlocked' && autoLockSuppressionRef.current === 0) {
            lock();
          }
        }, timeoutMs);
        return;
      }

      if (next === 'active') {
        clearTimer();
        if (backgroundAt !== null && autoLockSuppressionRef.current === 0) {
          const timeoutMs = Math.max(0, settingsRef.current.autoLockSeconds) * 1000;
          if (statusRef.current === 'unlocked' && Date.now() - backgroundAt >= timeoutMs) {
            lock();
          }
        }
        backgroundAt = null;
      }
    });

    return () => {
      subscription.remove();
      clearTimer();
    };
    // lock() only reads refs and stable setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Clean up pending timers when the provider itself unmounts.
  useEffect(
    () => () => {
      if (clipboardTimerRef.current) clearTimeout(clipboardTimerRef.current);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    },
    [],
  );

  // Notification actions: Mark done, Snooze 1h, Snooze tomorrow. They are
  // queued until the vault is unlocked because the database is unreadable
  // while locked.
  useEffect(() => {
    if (IS_WEB) return;
    const handleResponse = (response: Notifications.NotificationResponse) => {
      const action = actionFromResponse(response.actionIdentifier);
      if (!action) return; // Tapping the banner body just opens the app.
      const taskId = taskIdFromNotificationData(response.notification.request.content.data);
      if (!taskId) return;
      setPendingAction({
        taskId,
        action,
        notificationId: response.notification.request.identifier,
      });
    };

    const subscription = Notifications.addNotificationResponseReceivedListener(handleResponse);
    try {
      const last = Notifications.getLastNotificationResponse();
      if (last) {
        handleResponse(last);
        Notifications.clearLastNotificationResponse();
      }
    } catch {
      // No initial response is fine.
    }
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (status !== 'unlocked' || !pendingAction) return;
    const current = pendingAction;
    setPendingAction(null);
    (async () => {
      if (current.action === ACTION_MARK_DONE) {
        await completeTask(current.taskId);
      } else {
        await snoozeTask(current.taskId, current.action);
      }
      if (!IS_WEB) {
        await Notifications.dismissNotificationAsync(current.notificationId).catch(() => undefined);
      }
    })().catch(() => showToast('Could not update that reminder.', 'danger'));
    // completeTask and snoozeTask only use refs and stable setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingAction, status]);

  async function completeSetup(pin: string): Promise<UnlockResult> {
    try {
      const keyHex = await authService.createVault(pin);
      const caps = await getBiometricCapabilities();
      let bioOn = false;
      if (caps.available) {
        bioOn = await authService.authenticateWithBiometrics();
        await authService.setBiometricEnabled(bioOn);
      }
      if (masterKeyRef.current === null) {
        setCapabilities(caps);
        setBiometricEnabled(bioOn);
      }
      await activateSession(keyHex, {
        isNew: true,
        newSettings: {
          ...DEFAULT_SETTINGS,
          biometricEnabled: bioOn,
          notificationsEnabled: !IS_WEB,
        },
      });
      return { ok: true };
    } catch (error) {
      return failureFromError(error);
    }
  }

  async function unlockWithPin(pin: string): Promise<UnlockResult> {
    try {
      const keyHex = await authService.unlockWithPin(pin);
      await activateSession(keyHex, { isNew: false });
      return { ok: true };
    } catch (error) {
      return failureFromError(error);
    }
  }

  async function unlockWithBiometrics(): Promise<UnlockResult> {
    try {
      const keyHex = await authService.unlockWithBiometrics();
      await activateSession(keyHex, { isNew: false });
      return { ok: true };
    } catch (error) {
      return failureFromError(error);
    }
  }

  // ---------------------------------------------------------------------------
  // Tasks
  // ---------------------------------------------------------------------------

  async function saveTask(draft: TaskDraft, editingId?: string): Promise<string> {
    const repo = requireRepo();
    const now = new Date();
    const nowIso = now.toISOString();
    const title = draft.title.trim();
    if (!title) throw new Error('Add a title for this task.');

    const dueDate = draft.dueAt ? parseDate(draft.dueAt) : null;
    if (draft.dueAt && !dueDate) throw new Error('Choose a valid due date.');
    if (draft.recurrence.type !== 'none' && !dueDate) {
      throw new Error('Add a due date to use a repeat rule.');
    }

    const existing = editingId ? tasksRef.current.find((task) => task.id === editingId) : undefined;
    if (editingId && !existing) throw new Error('This task no longer exists.');

    const id = existing?.id ?? newId();
    const dueChanged = (existing?.dueAt ?? null) !== draft.dueAt;
    const recurrenceInput =
      existing && dueChanged
        ? { ...draft.recurrence, anchorDay: undefined, anchorMonth: undefined }
        : draft.recurrence;
    const recurrence = normalizeRecurrence(recurrenceInput, dueDate);
    const steps = draft.steps
      .map((row) => ({
        id: row.id,
        text: row.text.trim(),
        waitMinutes: clampStepWait(row.waitMinutes),
      }))
      .filter((row) => row.text.length > 0)
      .map((row) => {
        const previous = existing?.steps?.find((step) => step.id === row.id);
        return {
          ...row,
          completedAt: dueChanged ? null : previous?.completedAt ?? null,
        };
      });
    const remindBeforeMinutes =
      steps.length > 0 || draft.category === 'birthdays'
        ? 0
        : clampLeadMinutes(draft.remindBeforeMinutes, draft.category);

    const nextTasks: Task[] = tasksRef.current.map((task) => ({ ...task }));
    const nextVault: VaultItem[] = vaultRef.current.map((item) => ({ ...item }));
    const tasksToPersist: Task[] = [];
    const vaultsToPersist: VaultItem[] = [];

    let task: Task = {
      id,
      title,
      notes: draft.notes.trim(),
      dueAt: dueDate ? dueDate.toISOString() : null,
      priority: draft.priority,
      category: draft.category,
      recurrence,
      remindBeforeMinutes,
      keepAlerting: steps.length > 0 ? true : draft.keepAlerting,
      steps,
      vaultItemId: draft.vaultItemId,
      seriesId: recurrence.type === 'none' ? null : existing?.seriesId ?? existing?.id ?? id,
      createdAt: existing?.createdAt ?? nowIso,
      updatedAt: nowIso,
      completedAt: null,
      snoozedUntil: existing && !dueChanged ? existing.snoozedUntil : null,
    };

    if (task.vaultItemId && !nextVault.some((item) => item.id === task.vaultItemId)) {
      task.vaultItemId = null;
    }

    const taskIndex = nextTasks.findIndex((item) => item.id === id);
    if (taskIndex >= 0) nextTasks[taskIndex] = task;
    else nextTasks.push(task);
    const finalIndex = nextTasks.findIndex((item) => item.id === id);
    task = nextTasks[finalIndex]!;

    // Keep the one-to-one link between a task and a vault item consistent.
    const oldVaultId = existing?.vaultItemId ?? null;
    if (oldVaultId && oldVaultId !== task.vaultItemId) {
      const oldVault = nextVault.find((item) => item.id === oldVaultId);
      if (oldVault && oldVault.linkedTaskId === id) {
        oldVault.linkedTaskId = null;
        oldVault.updatedAt = nowIso;
        vaultsToPersist.push(oldVault);
      }
    }
    if (task.vaultItemId) {
      const selected = nextVault.find((item) => item.id === task.vaultItemId);
      if (!selected) {
        task = { ...task, vaultItemId: null };
        nextTasks[finalIndex] = task;
      } else {
        if (selected.linkedTaskId && selected.linkedTaskId !== id) {
          const otherIndex = nextTasks.findIndex((item) => item.id === selected.linkedTaskId);
          if (otherIndex >= 0 && nextTasks[otherIndex]!.vaultItemId === selected.id) {
            const other = { ...nextTasks[otherIndex]!, vaultItemId: null, updatedAt: nowIso };
            nextTasks[otherIndex] = other;
            tasksToPersist.push(other);
          }
        }
        if (selected.linkedTaskId !== id) {
          selected.linkedTaskId = id;
          selected.updatedAt = nowIso;
          vaultsToPersist.push(selected);
        }
      }
    }

    const previousItems = new Map(
      checklistRef.current.filter((item) => item.taskId === id).map((item) => [item.id, item]),
    );
    const items: ChecklistItem[] = draft.checklist
      .filter((row) => row.text.trim().length > 0)
      .map((row, index) => {
        const previous = previousItems.get(row.id);
        const text = row.text.trim();
        return {
          id: previous?.id ?? row.id ?? newId(),
          taskId: id,
          text,
          done: previous ? previous.done : Boolean(row.done),
          position: index,
          createdAt: previous?.createdAt ?? nowIso,
          updatedAt:
            previous && previous.text === text && previous.position === index
              ? previous.updatedAt
              : nowIso,
        };
      });

    // Persist first. In-memory state changes only after writes succeed.
    await repo.saveTask(task);
    await repo.replaceChecklist(id, items);
    for (const changed of tasksToPersist) await repo.saveTask(changed);
    for (const changed of vaultsToPersist) await repo.saveVaultItem(changed);

    setTasksState(nextTasks);
    setChecklistsState([...checklistRef.current.filter((item) => item.taskId !== id), ...items]);
    setVaultState(nextVault);
    syncReminders();
    return id;
  }

  async function finalizeCompletion(task: Task, now: Date): Promise<Task | null> {
    const repo = requireRepo();
    const nowIso = now.toISOString();
    const dueDate = parseDate(task.dueAt);
    const nextDue =
      dueDate && task.recurrence.type !== 'none'
        ? nextOccurrenceAfter(dueDate, task.recurrence, now)
        : null;

    const nextTasks: Task[] = tasksRef.current.map((item) => ({ ...item }));
    const nextVault: VaultItem[] = vaultRef.current.map((item) => ({ ...item }));
    const vaultsToPersist: VaultItem[] = [];

    const completed: Task = {
      ...task,
      completedAt: nowIso,
      snoozedUntil: null,
      updatedAt: nowIso,
    };
    nextTasks[nextTasks.findIndex((item) => item.id === task.id)] = completed;

    let nextTask: Task | null = null;
    let newItems: ChecklistItem[] = [];

    if (nextDue) {
      nextTask = {
        ...task,
        id: newId(),
        dueAt: nextDue.toISOString(),
        seriesId: task.seriesId ?? task.id,
        createdAt: nowIso,
        updatedAt: nowIso,
        completedAt: null,
        snoozedUntil: null,
        steps: getTaskSteps(task).map((step) => ({
          ...step,
          id: newId(),
          completedAt: null,
        })),
      };
      newItems = checklistRef.current
        .filter((item) => item.taskId === task.id)
        .sort((a, b) => a.position - b.position)
        .map((item, index) => ({
          id: newId(),
          taskId: nextTask!.id,
          text: item.text,
          done: false,
          position: index,
          createdAt: nowIso,
          updatedAt: nowIso,
        }));

      for (const vaultItem of nextVault) {
        if (nextTask.vaultItemId && vaultItem.id === nextTask.vaultItemId && vaultItem.linkedTaskId === task.id) {
          vaultItem.linkedTaskId = nextTask.id;
          vaultItem.updatedAt = nowIso;
          vaultsToPersist.push(vaultItem);
        } else if (vaultItem.linkedTaskId === task.id) {
          vaultItem.linkedTaskId = null;
          vaultItem.updatedAt = nowIso;
          vaultsToPersist.push(vaultItem);
        }
      }
      if (
        nextTask.vaultItemId &&
        !nextVault.some(
          (item) => item.id === nextTask!.vaultItemId && item.linkedTaskId === nextTask!.id,
        )
      ) {
        nextTask = { ...nextTask, vaultItemId: null };
      }
      nextTasks.push(nextTask);
    } else {
      for (const vaultItem of nextVault) {
        if (vaultItem.linkedTaskId === task.id) {
          vaultItem.linkedTaskId = null;
          vaultItem.updatedAt = nowIso;
          vaultsToPersist.push(vaultItem);
        }
      }
    }

    await repo.saveTask(completed);
    if (nextTask) {
      await repo.saveTask(nextTask);
      await repo.replaceChecklist(nextTask.id, newItems);
    }
    for (const changed of vaultsToPersist) await repo.saveVaultItem(changed);

    setTasksState(nextTasks);
    if (newItems.length > 0) setChecklistsState([...checklistRef.current, ...newItems]);
    setVaultState(nextVault);
    syncReminders();

    if (nextTask) {
      showToast('Done. Next reminder scheduled.', 'success');
    } else {
      showToast('Task completed.', 'success');
    }
    return nextTask;
  }

  async function completeTask(taskId: string): Promise<Task | null> {
    const task = tasksRef.current.find((item) => item.id === taskId && !item.completedAt);
    if (!task) return null;
    const steps = getTaskSteps(task);
    const stepIndex = nextIncompleteStepIndex(task);
    if (steps.length > 0 && stepIndex >= 0) {
      // A routine cannot be completed in one tap. Mark its current step instead.
      return completeStep(task.id, steps[stepIndex]!.id);
    }
    return finalizeCompletion(task, new Date());
  }

  async function completeStep(taskId: string, stepId: string): Promise<Task | null> {
    const repo = requireRepo();
    const task = tasksRef.current.find((item) => item.id === taskId && !item.completedAt);
    if (!task) return null;
    const steps = getTaskSteps(task);
    const currentIndex = nextIncompleteStepIndex(task);
    if (currentIndex < 0 || steps[currentIndex]!.id !== stepId) {
      showToast('Finish the earlier steps first.', 'default');
      return null;
    }

    const now = new Date();
    const nowIso = now.toISOString();
    const current = steps[currentIndex]!;
    const nextSteps = steps.map((step, index) =>
      index === currentIndex ? { ...step, completedAt: nowIso } : { ...step },
    );
    const updatedTask: Task = {
      ...task,
      steps: nextSteps,
      updatedAt: nowIso,
      snoozedUntil: null,
    };
    const remaining = nextSteps.findIndex((step) => !step.completedAt);
    if (remaining === -1) {
      return finalizeCompletion(updatedTask, now);
    }

    await repo.saveTask(updatedTask);
    setTasksState(tasksRef.current.map((item) => (item.id === taskId ? updatedTask : item)));
    syncReminders();
    showToast(
      current.waitMinutes > 0
        ? `Step done. Next alert in ${formatWaitMinutes(current.waitMinutes)}.`
        : 'Step done. Next step is due now.',
      'success',
    );
    return updatedTask;
  }

  async function snoozeTask(
    taskId: string,
    action: 'SNOOZE_1H' | 'SNOOZE_TOMORROW',
  ): Promise<void> {
    const repo = requireRepo();
    const task = tasksRef.current.find((item) => item.id === taskId && !item.completedAt);
    if (!task) return;

    const now = new Date();
    const untilIso = snoozeUntil(now, action).toISOString();
    const updated: Task = { ...task, snoozedUntil: untilIso, updatedAt: now.toISOString() };
    await repo.saveTask(updated);
    setTasksState(tasksRef.current.map((item) => (item.id === taskId ? updated : item)));
    syncReminders();
    showToast('Snoozed. The reminder will return.', 'default');
  }

  async function toggleChecklistItem(itemId: string): Promise<void> {
    const repo = requireRepo();
    const item = checklistRef.current.find((entry) => entry.id === itemId);
    if (!item) return;
    const updated: ChecklistItem = {
      ...item,
      done: !item.done,
      updatedAt: new Date().toISOString(),
    };
    await repo.saveChecklistItem(updated);
    setChecklistsState(
      checklistRef.current.map((entry) => (entry.id === itemId ? updated : entry)),
    );
  }

  async function deleteTask(taskId: string): Promise<void> {
    const repo = requireRepo();
    const task = tasksRef.current.find((item) => item.id === taskId);
    if (!task) return;
    const nowIso = new Date().toISOString();
    const nextVault = vaultRef.current.map((item) => ({ ...item }));
    const vaultsToPersist: VaultItem[] = [];
    for (const item of nextVault) {
      if (item.linkedTaskId === taskId || item.id === task.vaultItemId) {
        if (item.linkedTaskId !== null) {
          item.linkedTaskId = null;
          item.updatedAt = nowIso;
          vaultsToPersist.push(item);
        }
      }
    }

    await repo.deleteTask(task);
    for (const changed of vaultsToPersist) await repo.saveVaultItem(changed);

    setTasksState(tasksRef.current.filter((item) => item.id !== taskId));
    setChecklistsState(checklistRef.current.filter((item) => item.taskId !== taskId));
    setVaultState(nextVault);
    syncReminders();
    showToast('Task deleted.');
  }

  // ---------------------------------------------------------------------------
  // Vault
  // ---------------------------------------------------------------------------

  async function saveVaultItem(draft: VaultItemDraft, editingId?: string): Promise<string> {
    const repo = requireRepo();
    const nowIso = new Date().toISOString();
    const title = draft.title.trim();
    if (!title) throw new Error('Add a title for this vault item.');

    const existing = editingId ? vaultRef.current.find((item) => item.id === editingId) : undefined;
    if (editingId && !existing) throw new Error('This vault item no longer exists.');

    const id = existing?.id ?? newId();
    const targetTask = draft.linkedTaskId
      ? tasksRef.current.find((task) => task.id === draft.linkedTaskId && !task.completedAt)
      : undefined;

    const item: VaultItem = {
      id,
      title,
      username: draft.username.trim(),
      password: draft.password,
      url: draft.url.trim(),
      notes: draft.notes.trim(),
      linkedTaskId: targetTask?.id ?? null,
      createdAt: existing?.createdAt ?? nowIso,
      updatedAt: nowIso,
    };

    const nextVault: VaultItem[] = vaultRef.current.map((entry) => ({ ...entry }));
    const nextTasks: Task[] = tasksRef.current.map((entry) => ({ ...entry }));
    const vaultIndex = nextVault.findIndex((entry) => entry.id === id);
    if (vaultIndex >= 0) nextVault[vaultIndex] = item;
    else nextVault.push(item);

    const tasksToPersist: Task[] = [];
    const vaultsToPersist: VaultItem[] = [];

    const oldTaskId = existing?.linkedTaskId ?? null;
    if (oldTaskId && oldTaskId !== item.linkedTaskId) {
      const oldTaskIndex = nextTasks.findIndex((task) => task.id === oldTaskId);
      if (oldTaskIndex >= 0 && nextTasks[oldTaskIndex]!.vaultItemId === id) {
        const oldTask = { ...nextTasks[oldTaskIndex]!, vaultItemId: null, updatedAt: nowIso };
        nextTasks[oldTaskIndex] = oldTask;
        tasksToPersist.push(oldTask);
      }
    }

    if (item.linkedTaskId) {
      for (const other of nextVault) {
        if (other.id !== id && other.linkedTaskId === item.linkedTaskId) {
          other.linkedTaskId = null;
          other.updatedAt = nowIso;
          vaultsToPersist.push(other);
        }
      }
      const targetIndex = nextTasks.findIndex((task) => task.id === item.linkedTaskId);
      if (targetIndex >= 0 && nextTasks[targetIndex]!.vaultItemId !== id) {
        const targetTaskEntry = {
          ...nextTasks[targetIndex]!,
          vaultItemId: id,
          updatedAt: nowIso,
        };
        nextTasks[targetIndex] = targetTaskEntry;
        tasksToPersist.push(targetTaskEntry);
      }
    }

    await repo.saveVaultItem(item);
    for (const changed of vaultsToPersist) await repo.saveVaultItem(changed);
    for (const changed of tasksToPersist) await repo.saveTask(changed);

    setVaultState(nextVault);
    if (tasksToPersist.length > 0) {
      setTasksState(nextTasks);
      syncReminders();
    }
    return id;
  }

  async function deleteVaultItem(id: string): Promise<void> {
    const repo = requireRepo();
    const item = vaultRef.current.find((entry) => entry.id === id);
    if (!item) return;
    const nowIso = new Date().toISOString();
    const nextTasks = tasksRef.current.map((task) =>
      task.vaultItemId === id ? { ...task, vaultItemId: null, updatedAt: nowIso } : task,
    );
    const changedTasks = nextTasks.filter((task, index) => task !== tasksRef.current[index]);

    await repo.deleteVaultItem(id);
    for (const task of changedTasks) await repo.saveTask(task);

    setVaultState(vaultRef.current.filter((entry) => entry.id !== id));
    if (changedTasks.length > 0) {
      setTasksState(nextTasks);
      syncReminders();
    }
    showToast('Vault item deleted.');
  }

  async function copySecret(text: string, label: string): Promise<void> {
    if (!text) return;
    try {
      await Clipboard.setStringAsync(text);
    } catch {
      showToast('Could not copy to the clipboard.', 'danger');
      return;
    }
    if (clipboardTimerRef.current) clearTimeout(clipboardTimerRef.current);
    const clearsAt = Date.now() + CLIPBOARD_CLEAR_MS;
    setClipboardNotice({ label, clearsAt });
    clipboardTimerRef.current = setTimeout(() => {
      clipboardTimerRef.current = null;
      void Clipboard.setStringAsync('').catch(() => undefined);
      setClipboardNotice(null);
    }, CLIPBOARD_CLEAR_MS);
    showToast('Copied. Clipboard clears in 30 seconds.', 'success');
  }

  // ---------------------------------------------------------------------------
  // Settings, PIN, and backups
  // ---------------------------------------------------------------------------

  async function persistSettings(next: Settings): Promise<void> {
    const repo = requireRepo();
    await repo.saveSettings(next);
    setSettingsState(next);
    syncReminders();
  }

  async function updateSettings(patch: Partial<Settings>): Promise<void> {
    const next: Settings = sanitizeSettings({ ...settingsRef.current, ...patch });
    await persistSettings(next);
  }

  async function setNotificationsEnabled(enabled: boolean): Promise<boolean> {
    if (IS_WEB) {
      showToast('Reminders are available in the iOS and Android app.', 'default');
      return false;
    }
    let perm = await getNotificationPermissionState();
    if (enabled) {
      if (perm === 'undetermined') perm = await requestNotificationPermissions();
      if (perm === 'granted') {
        setExactAlarmGranted(await requestExactAlarmPermission());
      }
      setNotificationPermission(perm);
      if (perm !== 'granted') {
        showToast('Notifications are blocked in system settings.', 'danger');
        await updateSettings({ notificationsEnabled: false });
        return false;
      }
    }
    await updateSettings({ notificationsEnabled: enabled });
    return enabled;
  }

  async function enableBiometrics(): Promise<boolean> {
    if (!capabilities.available) {
      showToast('Biometrics are not available on this device.', 'danger');
      return false;
    }
    const confirmed = await authService.authenticateWithBiometrics();
    if (!confirmed) {
      showToast('Biometric unlock was not enabled.', 'default');
      return false;
    }
    await authService.setBiometricEnabled(true);
    setBiometricEnabled(true);
    await updateSettings({ biometricEnabled: true });
    showToast(`${capabilities.label} enabled.`, 'success');
    return true;
  }

  async function disableBiometrics(): Promise<void> {
    await authService.setBiometricEnabled(false);
    setBiometricEnabled(false);
    await updateSettings({ biometricEnabled: false });
    showToast('Biometric unlock turned off.', 'default');
  }

  async function changePin(currentPin: string, newPin: string): Promise<UnlockResult> {
    try {
      await authService.changePin(currentPin, newPin);
      showToast('Master PIN changed.', 'success');
      return { ok: true };
    } catch (error) {
      return failureFromError(error);
    }
  }

  async function requestExactAlarms(): Promise<boolean | null> {
    const granted = await requestExactAlarmPermission();
    setExactAlarmGranted(granted);
    return granted;
  }

  async function runWithAutoLockSuppressed<T>(task: () => Promise<T>): Promise<T> {
    autoLockSuppressionRef.current += 1;
    try {
      return await task();
    } finally {
      autoLockSuppressionRef.current = Math.max(0, autoLockSuppressionRef.current - 1);
    }
  }

  async function exportBackup(passphrase: string): Promise<ExportResult> {
    requireRepo();
    const data: LoadedVault = {
      tasks: tasksRef.current,
      checklistItems: checklistRef.current,
      vaultItems: vaultRef.current,
      settings: settingsRef.current,
    };
    // The system share sheet can move the app to the background. Pause
    // auto-lock only for the duration of the system UI.
    return runWithAutoLockSuppressed(() => exportEncryptedBackup(data, passphrase));
  }

  async function pickRestoreBackup(passphrase: string): Promise<RestorePickResult> {
    requireRepo();
    const picked = await runWithAutoLockSuppressed(() => pickBackupFileText());
    if (!picked) return { status: 'cancelled' };
    const snapshot = await decryptBackup(picked.text, passphrase);
    return { status: 'confirm', snapshot, fileName: picked.fileName };
  }

  async function applyRestore(snapshot: VaultSnapshot): Promise<void> {
    const repo = requireRepo();
    const bioAllowed = snapshot.settings.biometricEnabled && capabilities.available;
    const perm = IS_WEB ? 'unavailable' : await getNotificationPermissionState();
    const nextSettings: Settings = {
      ...sanitizeSettings(snapshot.settings),
      biometricEnabled: bioAllowed,
      notificationsEnabled: !IS_WEB && snapshot.settings.notificationsEnabled && perm === 'granted',
    };
    const data: LoadedVault = {
      tasks: snapshot.tasks,
      checklistItems: snapshot.checklistItems,
      vaultItems: snapshot.vaultItems,
      settings: nextSettings,
    };

    await repo.replaceAll(data);
    await authService.setBiometricEnabled(bioAllowed);
    setBiometricEnabled(bioAllowed);
    if (!IS_WEB) setNotificationPermission(perm);
    setSettingsState(nextSettings);
    setTasksState(data.tasks);
    setChecklistsState(data.checklistItems);
    setVaultState(data.vaultItems);
    syncReminders();
    showToast(
      `Restored ${data.tasks.length} ${data.tasks.length === 1 ? 'task' : 'tasks'} and ${
        data.vaultItems.length
      } ${data.vaultItems.length === 1 ? 'vault item' : 'vault items'}.`,
      'success',
    );
  }

  // Metadata such as notification permission can change while the app is
  // open (for example in system settings). Refresh on demand.
  void refreshMeta;

  const value: AppContextValue = {
    status,
    tasks,
    checklistItems,
    vaultItems,
    settings,
    capabilities,
    biometricEnabled,
    notificationPermission,
    exactAlarmGranted,
    clipboardNotice,
    toast,
    completeSetup,
    unlockWithPin,
    unlockWithBiometrics,
    lock,
    saveTask,
    completeTask,
    completeStep,
    snoozeTask,
    toggleChecklistItem,
    deleteTask,
    saveVaultItem,
    deleteVaultItem,
    copySecret,
    updateSettings,
    setNotificationsEnabled,
    enableBiometrics,
    disableBiometrics,
    changePin,
    requestExactAlarms,
    exportBackup,
    pickRestoreBackup,
    applyRestore,
    showToast,
    dismissToast,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const context = useContext(AppContext);
  if (!context) throw new Error('useApp must be used inside AppProvider.');
  return context;
}
