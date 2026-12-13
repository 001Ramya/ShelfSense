/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import type {
  CanteenDailyLog,
  CanteenMenuItem,
  Language,
  MlSuggestionsResponse,
  NavPage,
  UserProfile,
} from './types/index.ts';
import { auth, logOutFirebase } from './lib/firebase.ts';
import {
  apiFetch,
  getMemorySessionToken,
  getTodayISO,
  setMemorySessionToken,
} from './lib/api.ts';
import { AuthPages } from './components/AuthPages.tsx';
import { Layout } from './components/Layout.tsx';
import {
  DailyLogsPage,
  MenuCostsPage,
  MlSuggestionsPage,
  ModelTrainingPage,
  PolicySimulatorPage,
} from './components/MlPlannerPages.tsx';
import { SettingsPage } from './components/SupplierReportSettingsPages.tsx';

function getTomorrowISO(): string {
  const today = getTodayISO();
  const [y, m, d] = today.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + 1));
  return dt.toISOString().slice(0, 10);
}

export default function App() {
  const [authChecking, setAuthChecking] = useState(true);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [lang, setLang] = useState<Language>('en');
  const [activePage, setActivePage] = useState<NavPage>('ml-suggestions');

  // ML Scenario Controls
  const [targetDate, setTargetDate] = useState(getTomorrowISO());
  const [mealSlot, setMealSlot] = useState('All');
  const [dayType, setDayType] = useState('Normal');
  const [eventFlag, setEventFlag] = useState(false);
  const [penaltyOverride, setPenaltyOverride] = useState('');

  const [loading, setLoading] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);
  const [mlData, setMlData] = useState<MlSuggestionsResponse | null>(null);
  const [logs, setLogs] = useState<CanteenDailyLog[]>([]);
  const [items, setItems] = useState<CanteenMenuItem[]>([]);

  const loadMlWorkspace = useCallback(async () => {
    setLoading(true);
    setDataError(null);
    try {
      const params = new URLSearchParams({
        targetDate,
        mealSlot,
        dayType,
        eventFlag: String(eventFlag),
      });
      if (penaltyOverride !== '') {
        params.set('shortagePenaltyOverride', penaltyOverride);
      }

      const [sugRes, logRes, itemRes] = await Promise.all([
        apiFetch<MlSuggestionsResponse>(`/api/ml/suggestions?${params.toString()}`),
        apiFetch<{ logs: CanteenDailyLog[] }>('/api/ml/logs'),
        apiFetch<{ items: CanteenMenuItem[] }>('/api/ml/items'),
      ]);

      setMlData(sugRes);
      setLogs(logRes.logs);
      setItems(itemRes.items);
    } catch (err) {
      setDataError(
        err instanceof Error ? err.message : 'Unable to run ML forecast.',
      );
    } finally {
      setLoading(false);
    }
  }, [targetDate, mealSlot, dayType, eventFlag, penaltyOverride]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (fbUser) {
        try {
          const me = await apiFetch<{ user: UserProfile }>('/api/auth/me');
          setUser(me.user);
          setLang(me.user.preferredLanguage);
        } catch {
          setUser(null);
        } finally {
          setAuthChecking(false);
        }
      } else if (!getMemorySessionToken()) {
        setUser(null);
        setAuthChecking(false);
      } else {
        setAuthChecking(false);
      }
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (user) {
      loadMlWorkspace();
    }
  }, [user, loadMlWorkspace]);

  const handleAuthenticated = (profile: UserProfile) => {
    setUser(profile);
    setLang(profile.preferredLanguage);
    setActivePage('ml-suggestions');
  };

  const handleLogout = async () => {
    setMemorySessionToken(null);
    await logOutFirebase().catch(() => {});
    setUser(null);
    setMlData(null);
    setLogs([]);
    setItems([]);
  };

  const handleControlsChange = (next: {
    targetDate?: string;
    mealSlot?: string;
    dayType?: string;
    eventFlag?: boolean;
    penaltyOverride?: string;
  }) => {
    if (next.targetDate !== undefined) setTargetDate(next.targetDate);
    if (next.mealSlot !== undefined) setMealSlot(next.mealSlot);
    if (next.dayType !== undefined) setDayType(next.dayType);
    if (next.eventFlag !== undefined) setEventFlag(next.eventFlag);
    if (next.penaltyOverride !== undefined) setPenaltyOverride(next.penaltyOverride);
  };

  const handleRunAcceptanceTest = (test: 'AT-01' | 'AT-02' | 'AT-03') => {
    if (test === 'AT-01') {
      setActivePage('ml-logs');
    } else if (test === 'AT-02') {
      setEventFlag(false);
      setActivePage('ml-suggestions');
    } else if (test === 'AT-03') {
      setPenaltyOverride('45');
      setActivePage('ml-simulator');
    }
  };

  if (authChecking) {
    return (
      <div className="min-h-screen bg-[#F6F7F5] flex items-center justify-center p-6">
        <div className="text-sm font-medium text-stone-600">
          Loading ML Waste & Profit Planner...
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <AuthPages
        lang={lang}
        onLanguageChange={setLang}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  return (
    <Layout
      user={user}
      lang={lang}
      activePage={activePage}
      onNavigate={setActivePage}
      onLanguageChange={setLang}
      onRetrainMl={loadMlWorkspace}
      onLogout={handleLogout}
    >
      {dataError && (
        <div className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 flex items-center justify-between gap-4">
          <span>{dataError}</span>
          <button
            type="button"
            onClick={loadMlWorkspace}
            className="rounded-md bg-white px-3 py-1 text-xs font-semibold text-red-700 border border-red-200 hover:bg-red-100"
          >
            Retry
          </button>
        </div>
      )}

      {activePage === 'ml-suggestions' && (
        <MlSuggestionsPage
          data={mlData}
          loading={loading}
          lang={lang}
          targetDate={targetDate}
          mealSlot={mealSlot}
          dayType={dayType}
          eventFlag={eventFlag}
          penaltyOverride={penaltyOverride}
          onControlsChange={handleControlsChange}
          onRefresh={loadMlWorkspace}
        />
      )}

      {activePage === 'ml-simulator' && (
        <PolicySimulatorPage
          data={mlData}
          penaltyOverride={penaltyOverride}
          onPenaltyChange={setPenaltyOverride}
        />
      )}

      {activePage === 'ml-training' && (
        <ModelTrainingPage
          data={mlData}
          onRetrain={loadMlWorkspace}
          onRunAcceptanceTest={handleRunAcceptanceTest}
        />
      )}

      {activePage === 'ml-logs' && (
        <DailyLogsPage logs={logs} items={items} onRefresh={loadMlWorkspace} />
      )}

      {activePage === 'ml-menu' && (
        <MenuCostsPage items={items} onRefresh={loadMlWorkspace} />
      )}

      {activePage === 'settings' && (
        <SettingsPage
          user={user}
          lang={lang}
          onLanguageChange={setLang}
          onUserUpdated={setUser}
          onRefreshAll={loadMlWorkspace}
        />
      )}
    </Layout>
  );
}
