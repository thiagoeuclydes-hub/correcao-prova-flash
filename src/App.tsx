import { useCallback, useEffect, useState } from 'react';
import {
  createDefaultExam,
  LIMITS,
  type AppTab,
  type Exam,
  type ExamResult,
  type ToastMessage,
} from './types';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoginScreen } from './components/LoginScreen';
import { TopBar } from './components/TopBar';
import { ExamBuilderTab } from './components/ExamBuilderTab';
import { ScannerTab } from './components/ScannerTab';
import { ResultsTab } from './components/ResultsTab';
import { GuideTab } from './components/GuideTab';
import { ExamsModal } from './components/ExamsModal';
import { ShareExamModal } from './components/ShareExamModal';
import { decodeExamTransferInput } from './lib/transfer';

const STORAGE_EXAMS_KEY = 'prova_flash_exams_v1';
const STORAGE_ACTIVE_KEY = 'prova_flash_active_exam_v1';
const STORAGE_RESULTS_KEY = 'prova_flash_results_v1';

function loadLocalExams(): Exam[] {
  try {
    const raw = localStorage.getItem(STORAGE_EXAMS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch {
    // fallback
  }
  return [createDefaultExam('professor')];
}

function loadLocalResults(): ExamResult[] {
  try {
    const raw = localStorage.getItem(STORAGE_RESULTS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // fallback
  }
  return [];
}

function parseSharedExamFromHash(): Exam | null {
  if (typeof window === 'undefined') return null;
  if (!window.location.hash.startsWith('#import=')) return null;
  return decodeExamTransferInput(window.location.hash);
}

function sanitizeExamPayload(exam: Exam, ownerId: string): Exam {
  return {
    id: exam.id,
    ownerId,
    title: (exam.title || 'Avaliação').trim().slice(0, LIMITS.TITLE_MAX) || 'Avaliação',
    subject: (exam.subject || 'Geral').trim().slice(0, LIMITS.SUBJECT_MAX) || 'Geral',
    studentClass: (exam.studentClass || 'Turma A').trim().slice(0, LIMITS.CLASS_MAX) || 'Turma A',
    totalScore: Math.min(
      LIMITS.TOTAL_SCORE_MAX,
      Math.max(LIMITS.TOTAL_SCORE_MIN, Number(exam.totalScore) || 10)
    ),
    questions: exam.questions.slice(0, LIMITS.QUESTIONS_MAX).map((q, idx) => ({
      num: idx + 1,
      type: q.type === 'open' ? 'open' : 'objective',
      answer: q.answer || 'A',
      expectedAnswer: (q.expectedAnswer || '').toUpperCase().slice(0, LIMITS.OPEN_ANSWER_MAX),
    })),
    updatedAtMs: Date.now(),
  };
}

function WorkspaceApp() {
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [authUsername, setAuthUsername] = useState<string>('');
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<AppTab>('criar');
  const [exams, setExams] = useState<Exam[]>(() => loadLocalExams());
  const [activeExamId, setActiveExamId] = useState<string>(() => {
    const savedId = localStorage.getItem(STORAGE_ACTIVE_KEY);
    const localList = loadLocalExams();
    return savedId && localList.some((e) => e.id === savedId) ? savedId : localList[0]?.id || '';
  });
  const [results, setResults] = useState<ExamResult[]>(() => loadLocalResults());
  const [examsModalOpen, setExamsModalOpen] = useState(false);
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [confirmState, setConfirmState] = useState<{
    title: string;
    message: string;
    onConfirm: () => void;
  } | null>(null);

  const notify = useCallback((message: string, type: ToastMessage['type'] = 'info') => {
    const id = crypto.randomUUID();
    setToasts((prev) => [...prev, { id, message, type }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3800);
  }, []);

  // Import shared exam from URL hash (#import=...) if opened on mobile
  useEffect(() => {
    const imported = parseSharedExamFromHash();
    if (imported) {
      const clean = sanitizeExamPayload(imported, 'professor');
      setExams((prev) => {
        const filtered = prev.filter((e) => e.id !== clean.id);
        return [clean, ...filtered];
      });
      setActiveExamId(clean.id);
      window.history.replaceState(null, '', window.location.pathname);
      notify(`Prova "${clean.title}" (${clean.id}) carregada!`, 'success');
    }
  }, [notify]);

  // Persist exams and results automatically
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_EXAMS_KEY, JSON.stringify(exams));
      if (activeExamId) localStorage.setItem(STORAGE_ACTIVE_KEY, activeExamId);
      localStorage.setItem(STORAGE_RESULTS_KEY, JSON.stringify(results));
    } catch {
      // ignore storage quota errors
    }
  }, [exams, activeExamId, results]);

  const activeExam = exams.find((e) => e.id === activeExamId) || exams[0];

  const handleUpdateExam = (updated: Exam) => {
    const clean = sanitizeExamPayload(updated, authUsername || 'professor');
    setExams((prev) => prev.map((e) => (e.id === clean.id ? clean : e)));
  };

  const handleSaveExamNow = (examToSave: Exam) => {
    const clean = sanitizeExamPayload(examToSave, authUsername || 'professor');
    setExams((prev) => prev.map((e) => (e.id === clean.id ? clean : e)));
    notify(`Prova "${clean.title}" salva.`, 'success');
  };

  const handleCreateNewExam = () => {
    const created = createDefaultExam(authUsername || 'professor');
    created.title = `Nova Avaliação (${exams.length + 1})`;
    setExams((prev) => [created, ...prev]);
    setActiveExamId(created.id);
    notify('Nova prova criada.', 'info');
  };

  const handleDeleteExam = (examId: string) => {
    setConfirmState({
      title: 'Excluir prova',
      message: 'Deseja excluir esta prova da sua lista?',
      onConfirm: () => {
        setConfirmState(null);
        setExams((prev) => {
          const remaining = prev.filter((e) => e.id !== examId);
          if (remaining.length === 0) {
            const fresh = createDefaultExam(authUsername || 'professor');
            setActiveExamId(fresh.id);
            return [fresh];
          }
          if (activeExamId === examId) {
            setActiveExamId(remaining[0].id);
          }
          return remaining;
        });
        notify('Prova excluída.', 'info');
      },
    });
  };

  const handleSelectExamByCode = async (code: string): Promise<Exam | null> => {
    const clean = code.trim().toUpperCase();
    const found = exams.find((e) => e.id === clean);
    if (found) {
      setActiveExamId(found.id);
      return found;
    }
    return null;
  };

  const handleSaveResult = async (
    resultInput: Omit<ExamResult, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ): Promise<boolean> => {
    const resultId = crypto.randomUUID();
    const record: ExamResult = {
      ...resultInput,
      id: resultId,
      ownerId: authUsername || 'professor',
      createdAtMs: Date.now(),
    };
    setResults((prev) => [record, ...prev]);
    notify(`Nota de ${record.studentName} salva!`, 'success');
    return true;
  };

  const handleDeleteResult = (resultId: string) => {
    setConfirmState({
      title: 'Excluir nota',
      message: 'Deseja remover o resultado deste aluno?',
      onConfirm: () => {
        setConfirmState(null);
        setResults((prev) => prev.filter((r) => r.id !== resultId));
        notify('Nota removida.', 'info');
      },
    });
  };

  const handleClearExamResults = () => {
    if (!activeExam) return;
    setConfirmState({
      title: 'Limpar notas da turma',
      message: `Deseja apagar todas as notas salvas para "${activeExam.title}"?`,
      onConfirm: () => {
        setConfirmState(null);
        setResults((prev) => prev.filter((r) => r.examId !== activeExam.id));
        notify('Resultados da turma apagados.', 'info');
      },
    });
  };

  const handleImportTransferCode = (rawInput: string): boolean => {
    const imported = decodeExamTransferInput(rawInput);
    if (!imported) return false;
    const clean = sanitizeExamPayload(imported, authUsername || 'professor');
    setExams((prev) => {
      const filtered = prev.filter((e) => e.id !== clean.id);
      return [clean, ...filtered];
    });
    setActiveExamId(clean.id);
    notify(`Prova "${clean.title}" (${clean.id}) importada!`, 'success');
    return true;
  };

  const handleImportBackup = async (data: { exams?: Exam[]; results?: ExamResult[] }) => {
    if (Array.isArray(data.exams)) {
      setExams((prev) => {
        const merged = [...prev];
        for (const ex of data.exams!) {
          if (ex?.id && !merged.some((p) => p.id === ex.id)) {
            merged.unshift(sanitizeExamPayload(ex, authUsername || 'professor'));
          }
        }
        return merged;
      });
    }
    if (Array.isArray(data.results)) {
      setResults((prev) => {
        const merged = [...prev];
        for (const res of data.results!) {
          if (res?.id && !merged.some((p) => p.id === res.id)) {
            merged.unshift(res);
          }
        }
        return merged;
      });
    }
    notify('Backup restaurado com sucesso.', 'success');
  };

  if (!authToken) {
    return (
      <LoginScreen
        initialNotice={sessionNotice}
        onAuthenticated={(token, username) => {
          setSessionNotice(null);
          setAuthToken(token);
          setAuthUsername(username);
        }}
      />
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Toasts */}
      <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none px-4 sm:px-0">
        {toasts.map((toast) => {
          const styles = {
            success: 'bg-emerald-700 text-white',
            error: 'bg-rose-700 text-white',
            warning: 'bg-amber-500 text-slate-950',
            info: 'bg-slate-900 text-white',
          };
          return (
            <div
              key={toast.id}
              className={`${styles[toast.type]} px-4 py-3 rounded-lg shadow-lg text-xs sm:text-sm font-medium pointer-events-auto`}
            >
              {toast.message}
            </div>
          );
        })}
      </div>

      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        username={authUsername}
        onSignOut={() => {
          setAuthToken(null);
          setAuthUsername('');
        }}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
        {activeTab === 'criar' && activeExam && (
          <ExamBuilderTab
            exam={activeExam}
            examsCount={exams.length}
            isSignedIn={false}
            isSaving={false}
            onUpdateExam={handleUpdateExam}
            onSaveExam={handleSaveExamNow}
            onCreateNewExam={handleCreateNewExam}
            onOpenExamsModal={() => setExamsModalOpen(true)}
            onOpenShareModal={() => setShareModalOpen(true)}
            onNotify={notify}
          />
        )}

        {activeTab === 'corrigir' && activeExam && (
          <ScannerTab
            exam={activeExam}
            allExams={exams}
            authToken={authToken}
            onSessionExpired={() => {
              setSessionNotice('Sua sessão expirou. Entre novamente para continuar.');
              setAuthToken(null);
            }}
            onSelectExamByCode={handleSelectExamByCode}
            onSaveResult={handleSaveResult}
            onNotify={notify}
          />
        )}

        {activeTab === 'resultados' && activeExam && (
          <ResultsTab
            exam={activeExam}
            allExams={exams}
            results={results}
            onDeleteResult={handleDeleteResult}
            onClearExamResults={handleClearExamResults}
            onImportBackup={handleImportBackup}
            onGoToScanner={() => setActiveTab('corrigir')}
            onNotify={notify}
          />
        )}

        {activeTab === 'ajuda' && <GuideTab />}
      </main>

      <ExamsModal
        isOpen={examsModalOpen}
        exams={exams}
        activeExamId={activeExamId}
        onSelectExam={(id) => setActiveExamId(id)}
        onDeleteExam={handleDeleteExam}
        onImportTransferCode={handleImportTransferCode}
        onClose={() => setExamsModalOpen(false)}
      />

      {activeExam && (
        <ShareExamModal
          isOpen={shareModalOpen}
          exam={activeExam}
          onClose={() => setShareModalOpen(false)}
          onNotify={notify}
        />
      )}

      {confirmState && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-sm w-full p-5 border border-slate-200 space-y-4">
            <h2 className="text-base font-bold text-slate-900">{confirmState.title}</h2>
            <p className="text-xs text-slate-600 leading-relaxed">{confirmState.message}</p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmState(null)}
                className="px-4 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-colors"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={confirmState.onConfirm}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition-colors"
              >
                Confirmar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <WorkspaceApp />
    </ErrorBoundary>
  );
}
