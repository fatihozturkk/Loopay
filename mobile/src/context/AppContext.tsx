import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  LoopayApiClient,
  type AnalyticsSummary,
  type CatalogService,
  type FeedbackCreate,
  type Subscription,
  type SubscriptionCreate,
  type SubscriptionUpdate,
  type User,
  type Workspace,
  type WorkspaceType,
  type WorkspaceUpdate,
} from '@loopay/shared';
import { getApiBaseUrl } from '../config';

const TOKEN_KEY = 'loopay_mobile_token';
const WS_TYPE_KEY = 'loopay_mobile_ws_type';

interface AppContextValue {
  api: LoopayApiClient;
  user: User | null;
  workspaces: Workspace[];
  activeWorkspace: Workspace | null;
  activeWorkspaceType: WorkspaceType;
  subscriptions: Subscription[];
  summary: AnalyticsSummary | null;
  catalog: CatalogService[];
  loading: boolean;
  refreshing: boolean;
  setActiveWorkspaceType: (type: WorkspaceType) => void;
  loginDemo: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  register: (fullName: string, email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshAll: () => Promise<void>;
  createSubscription: (payload: SubscriptionCreate) => Promise<Subscription>;
  updateSubscription: (id: string, payload: SubscriptionUpdate) => Promise<Subscription>;
  deleteSubscription: (id: string) => Promise<void>;
  updateActiveWorkspace: (patch: WorkspaceUpdate) => Promise<Workspace | null>;
  submitFeedback: (payload: FeedbackCreate) => Promise<void>;
  exportBackupJson: () => Promise<string>;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const tokenRef = useRef<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [activeWorkspaceType, setActiveWorkspaceTypeState] = useState<WorkspaceType>('personal');
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [summary, setSummary] = useState<AnalyticsSummary | null>(null);
  const [catalog, setCatalog] = useState<CatalogService[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const api = useMemo(
    () => new LoopayApiClient(getApiBaseUrl(), () => tokenRef.current),
    []
  );

  const activeWorkspace = useMemo(() => {
    if (workspaces.length === 0) return null;
    return workspaces.find((w) => w.type === activeWorkspaceType) ?? workspaces[0];
  }, [workspaces, activeWorkspaceType]);

  const setActiveWorkspaceType = useCallback((type: WorkspaceType) => {
    setActiveWorkspaceTypeState(type);
    void AsyncStorage.setItem(WS_TYPE_KEY, type);
  }, []);

  const loadWorkspaceData = useCallback(
    async (ws: Workspace) => {
      const [subs, sum, cat] = await Promise.all([
        api.listSubscriptions({ workspace_id: ws.id }),
        api.getAnalyticsSummary(ws.id),
        api.listCatalog({ workspace_type: ws.type }),
      ]);
      setSubscriptions(subs);
      setSummary(sum);
      setCatalog(cat);
    },
    [api]
  );

  const hydrateSession = useCallback(async () => {
    try {
      const [storedToken, storedWsType] = await Promise.all([
        AsyncStorage.getItem(TOKEN_KEY),
        AsyncStorage.getItem(WS_TYPE_KEY),
      ]);
      if (storedWsType === 'business' || storedWsType === 'personal') {
        setActiveWorkspaceTypeState(storedWsType);
      }
      if (!storedToken) {
        setLoading(false);
        return;
      }
      tokenRef.current = storedToken;
      const [me, wsList] = await Promise.all([api.me(), api.listWorkspaces()]);
      setUser(me);
      setWorkspaces(wsList);
    } catch {
      tokenRef.current = null;
      await AsyncStorage.removeItem(TOKEN_KEY);
      setUser(null);
      setWorkspaces([]);
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    void hydrateSession();
  }, [hydrateSession]);

  useEffect(() => {
    if (activeWorkspace) {
      void loadWorkspaceData(activeWorkspace);
    }
  }, [activeWorkspace, loadWorkspaceData]);

  const applyAuth = useCallback(
    async (token: string, nextUser: User) => {
      tokenRef.current = token;
      await AsyncStorage.setItem(TOKEN_KEY, token);
      setUser(nextUser);
      const wsList = await api.listWorkspaces();
      setWorkspaces(wsList);
    },
    [api]
  );

  const loginDemo = useCallback(async () => {
    const res = await api.demoLogin();
    await applyAuth(res.access_token, res.user);
  }, [api, applyAuth]);

  const login = useCallback(
    async (email: string, password: string) => {
      const res = await api.login({ email, password });
      await applyAuth(res.access_token, res.user);
    },
    [api, applyAuth]
  );

  const register = useCallback(
    async (fullName: string, email: string, password: string) => {
      const res = await api.register({ full_name: fullName, email, password });
      await applyAuth(res.access_token, res.user);
    },
    [api, applyAuth]
  );

  const logout = useCallback(async () => {
    tokenRef.current = null;
    await AsyncStorage.removeItem(TOKEN_KEY);
    setUser(null);
    setWorkspaces([]);
    setSubscriptions([]);
    setSummary(null);
  }, []);

  const refreshAll = useCallback(async () => {
    if (!activeWorkspace) return;
    setRefreshing(true);
    try {
      await loadWorkspaceData(activeWorkspace);
    } finally {
      setRefreshing(false);
    }
  }, [activeWorkspace, loadWorkspaceData]);

  const createSubscription = useCallback(
    async (payload: SubscriptionCreate) => {
      const created = await api.createSubscription(payload);
      await refreshAll();
      return created;
    },
    [api, refreshAll]
  );

  const updateSubscription = useCallback(
    async (id: string, payload: SubscriptionUpdate) => {
      const updated = await api.updateSubscription(id, payload);
      await refreshAll();
      return updated;
    },
    [api, refreshAll]
  );

  const deleteSubscription = useCallback(
    async (id: string) => {
      await api.deleteSubscription(id);
      await refreshAll();
    },
    [api, refreshAll]
  );

  const updateActiveWorkspace = useCallback(
    async (patch: WorkspaceUpdate) => {
      if (!activeWorkspace) return null;
      const updated = await api.updateWorkspace(activeWorkspace.id, patch);
      setWorkspaces((prev) => prev.map((w) => (w.id === updated.id ? updated : w)));
      return updated;
    },
    [activeWorkspace, api]
  );

  const submitFeedback = useCallback(
    async (payload: FeedbackCreate) => {
      await api.submitFeedback(payload);
    },
    [api]
  );

  const exportBackupJson = useCallback(async () => {
    if (!activeWorkspace) return '';
    return api.exportSubscriptions(activeWorkspace.id, 'json');
  }, [activeWorkspace, api]);

  return (
    <AppContext.Provider
      value={{
        api,
        user,
        workspaces,
        activeWorkspace,
        activeWorkspaceType,
        subscriptions,
        summary,
        catalog,
        loading,
        refreshing,
        setActiveWorkspaceType,
        loginDemo,
        login,
        register,
        logout,
        refreshAll,
        createSubscription,
        updateSubscription,
        deleteSubscription,
        updateActiveWorkspace,
        submitFeedback,
        exportBackupJson,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
