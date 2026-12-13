import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  LoopayApiClient,
  LoopayApiError,
  type ConnectedEmailAccount,
  type DeleteGoogleAccountResponse,
  type User,
  type Workspace,
  type WorkspaceType,
  type WorkspaceUpdate,
} from '@loopay/shared';

type ThemeMode = 'light' | 'dark' | 'system';

interface AuthContextValue {
  api: LoopayApiClient;
  token: string | null;
  user: User | null;
  workspaces: Workspace[];
  activeWorkspace: Workspace | null;
  activeWorkspaceType: WorkspaceType;
  loading: boolean;
  theme: ThemeMode;
  googleConfigured: boolean;
  oauthError: string | null;
  gmailScopeMissing: boolean;
  linkedGmailNotice: boolean;
  connectedAccounts: ConnectedEmailAccount[];
  pendingOpenSmartImport: boolean;
  setTheme: (mode: ThemeMode) => void;
  setActiveWorkspaceType: (type: WorkspaceType) => void;
  loginWithToken: (token: string, user: User) => Promise<void>;
  loginDemo: () => Promise<void>;
  startGoogleLogin: (options?: { openImport?: boolean }) => void;
  startGoogleLink: (options?: { openImport?: boolean }) => Promise<void>;
  refreshConnectedAccounts: () => Promise<void>;
  disconnectGoogleAccount: (
    accountId: string,
    deleteSubscriptions?: boolean
  ) => Promise<DeleteGoogleAccountResponse>;
  clearOauthError: () => void;
  setGmailScopeMissing: (missing: boolean) => void;
  clearGmailScopeMissing: () => void;
  clearLinkedGmailNotice: () => void;
  clearPendingOpenSmartImport: () => void;
  refreshWorkspaces: () => Promise<void>;
  updateActiveWorkspace: (patch: WorkspaceUpdate) => Promise<Workspace | null>;
  logout: () => void;
}

const rawApiUrl = (import.meta.env.VITE_API_URL ?? '').trim();
export const API_BASE_URL = (rawApiUrl || 'http://localhost:8001').replace(/\/+$/, '');

const AuthContext = createContext<AuthContextValue | null>(null);

const TOKEN_KEY = 'loopay_token';
const WORKSPACE_TYPE_KEY = 'loopay_ws_type';
const THEME_KEY = 'loopay_theme';

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [token, setToken] = useState<string | null>(() => localStorage.getItem(TOKEN_KEY));
  const [user, setUser] = useState<User | null>(null);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [activeWorkspaceType, setActiveWorkspaceTypeState] = useState<WorkspaceType>(() => {
    const saved = localStorage.getItem(WORKSPACE_TYPE_KEY);
    return saved === 'business' ? 'business' : 'personal';
  });
  const [loading, setLoading] = useState<boolean>(true);
  const [googleConfigured, setGoogleConfigured] = useState<boolean>(false);
  const [oauthError, setOauthError] = useState<string | null>(null);
  const [gmailScopeMissing, setGmailScopeMissing] = useState<boolean>(false);
  const [linkedGmailNotice, setLinkedGmailNotice] = useState<boolean>(false);
  const [connectedAccounts, setConnectedAccounts] = useState<ConnectedEmailAccount[]>([]);
  const [pendingOpenSmartImport, setPendingOpenSmartImport] = useState<boolean>(false);
  const [theme, setThemeState] = useState<ThemeMode>('light');

  const api = useMemo(
    () => new LoopayApiClient(API_BASE_URL, () => localStorage.getItem(TOKEN_KEY)),
    []
  );

  // Enforce Warm Cream & Deep Emerald light editorial theme
  useEffect(() => {
    document.documentElement.classList.remove('dark');
    localStorage.setItem(THEME_KEY, 'light');
  }, [theme]);

  const setTheme = useCallback((_mode: ThemeMode) => {
    setThemeState('light');
  }, []);

  const setActiveWorkspaceType = useCallback((type: WorkspaceType) => {
    setActiveWorkspaceTypeState(type);
    localStorage.setItem(WORKSPACE_TYPE_KEY, type);
  }, []);

  const loadSession = useCallback(async () => {
    if (window.location.hash) {
      const rawHash = window.location.hash.startsWith('#')
        ? window.location.hash.slice(1)
        : window.location.hash;
      const hashParams = new URLSearchParams(rawHash);
      const oauthToken = hashParams.get('oauth_token');
      const oauthLinked = hashParams.get('oauth_linked') === '1';
      const err = hashParams.get('oauth_error');
      const openImport = hashParams.get('open_import');
      const scopeMissingFlag =
        hashParams.get('gmail_scope_missing') === '1' || err === 'gmail_scope_missing';
      if (oauthToken || oauthLinked || err || openImport || scopeMissingFlag) {
        if (oauthToken) {
          localStorage.setItem(TOKEN_KEY, oauthToken);
          setToken(oauthToken);
        }
        if (oauthLinked) {
          setLinkedGmailNotice(true);
        }
        if (scopeMissingFlag) {
          setGmailScopeMissing(true);
          if (!oauthToken && !oauthLinked && err) {
            setOauthError(err);
          }
        } else {
          setGmailScopeMissing(false);
          if (err) {
            setOauthError(err);
          }
        }
        if (openImport === '1') {
          setPendingOpenSmartImport(true);
        }
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
      }
    }

    const currentToken = localStorage.getItem(TOKEN_KEY);
    if (!currentToken) {
      setUser(null);
      setWorkspaces([]);
      setConnectedAccounts([]);
      setLoading(false);
      return;
    }
    try {
      const [me, ws, accounts] = await Promise.all([
        api.me(),
        api.listWorkspaces(),
        api.listGoogleAccounts().catch(() => [] as ConnectedEmailAccount[]),
      ]);
      setUser(me);
      setWorkspaces(ws);
      setConnectedAccounts(accounts);
      if (me.gmail_connected) {
        setGmailScopeMissing(false);
      }
    } catch (err) {
      if (err instanceof LoopayApiError && err.status === 401) {
        localStorage.removeItem(TOKEN_KEY);
        setToken(null);
        setUser(null);
        setWorkspaces([]);
        setConnectedAccounts([]);
      }
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    void loadSession();
    api
      .getGoogleAuthStatus()
      .then((res) => setGoogleConfigured(Boolean(res.configured)))
      .catch(() => setGoogleConfigured(false));
  }, [loadSession, api]);

  const loginWithToken = useCallback(
    async (newToken: string, newUser: User) => {
      localStorage.setItem(TOKEN_KEY, newToken);
      try {
        const [ws, accounts] = await Promise.all([
          api.listWorkspaces(),
          api.listGoogleAccounts().catch(() => [] as ConnectedEmailAccount[]),
        ]);
        setToken(newToken);
        setWorkspaces(ws);
        setConnectedAccounts(accounts);
        setUser(newUser);
      } catch (err) {
        localStorage.removeItem(TOKEN_KEY);
        throw err;
      }
    },
    [api]
  );

  const loginDemo = useCallback(async () => {
    const res = await api.demoLogin();
    await loginWithToken(res.access_token, res.user);
  }, [api, loginWithToken]);

  const refreshWorkspaces = useCallback(async () => {
    if (!localStorage.getItem(TOKEN_KEY)) return;
    const ws = await api.listWorkspaces();
    setWorkspaces(ws);
  }, [api]);

  const activeWorkspace = useMemo(() => {
    if (workspaces.length === 0) return null;
    return workspaces.find((w) => w.type === activeWorkspaceType) ?? workspaces[0];
  }, [workspaces, activeWorkspaceType]);

  const updateActiveWorkspace = useCallback(
    async (patch: WorkspaceUpdate) => {
      if (!activeWorkspace) return null;
      const updated = await api.updateWorkspace(activeWorkspace.id, patch);
      setWorkspaces((prev) => prev.map((w) => (w.id === updated.id ? updated : w)));
      return updated;
    },
    [activeWorkspace, api]
  );

  const startGoogleLogin = useCallback((options?: { openImport?: boolean }) => {
    const params = new URLSearchParams({
      return_to: window.location.origin,
    });
    if (options?.openImport) {
      params.set('open_import', '1');
    }
    window.location.assign(`${API_BASE_URL}/api/auth/google/login?${params.toString()}`);
  }, []);

  const startGoogleLink = useCallback(
    async (options?: { openImport?: boolean }) => {
      const res = await api.getGoogleLinkUrl({
        returnTo: window.location.origin,
        openImport: options?.openImport,
      });
      window.location.assign(res.auth_url);
    },
    [api]
  );

  const refreshConnectedAccounts = useCallback(async () => {
    if (!localStorage.getItem(TOKEN_KEY)) return;
    const [me, accounts] = await Promise.all([api.me(), api.listGoogleAccounts()]);
    setUser(me);
    setConnectedAccounts(accounts);
    if (me.gmail_connected) {
      setGmailScopeMissing(false);
    }
  }, [api]);

  const disconnectGoogleAccount = useCallback(
    async (accountId: string, deleteSubscriptions = false) => {
      const res = await api.deleteGoogleAccount(accountId, deleteSubscriptions);
      await refreshConnectedAccounts();
      return res;
    },
    [api, refreshConnectedAccounts]
  );

  const clearOauthError = useCallback(() => setOauthError(null), []);
  const clearGmailScopeMissing = useCallback(() => setGmailScopeMissing(false), []);
  const clearLinkedGmailNotice = useCallback(() => setLinkedGmailNotice(false), []);
  const clearPendingOpenSmartImport = useCallback(() => setPendingOpenSmartImport(false), []);

  const logout = useCallback(() => {
    void api.logout().catch(() => {});
    localStorage.removeItem(TOKEN_KEY);
    setToken(null);
    setUser(null);
    setWorkspaces([]);
    setConnectedAccounts([]);
    setGmailScopeMissing(false);
    setLinkedGmailNotice(false);
    setPendingOpenSmartImport(false);
  }, [api]);

  return (
    <AuthContext.Provider
      value={{
        api,
        token,
        user,
        workspaces,
        activeWorkspace,
        activeWorkspaceType,
        loading,
        theme,
        googleConfigured,
        oauthError,
        gmailScopeMissing,
        linkedGmailNotice,
        connectedAccounts,
        pendingOpenSmartImport,
        setTheme,
        setActiveWorkspaceType,
        loginWithToken,
        loginDemo,
        startGoogleLogin,
        startGoogleLink,
        refreshConnectedAccounts,
        disconnectGoogleAccount,
        clearOauthError,
        setGmailScopeMissing,
        clearGmailScopeMissing,
        clearLinkedGmailNotice,
        clearPendingOpenSmartImport,
        refreshWorkspaces,
        updateActiveWorkspace,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
