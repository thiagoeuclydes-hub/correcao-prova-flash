import { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, QrCode, Smartphone, X } from 'lucide-react';
import type { Exam } from '../types';

interface ShareExamModalProps {
  isOpen: boolean;
  exam: Exam;
  onClose: () => void;
  onNotify: (msg: string, type: 'success' | 'error' | 'info' | 'warning') => void;
}

export function ShareExamModal({ isOpen, exam, onClose, onNotify }: ShareExamModalProps) {
  const [qrUrl, setQrUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);

  const shareUrl = useMemo(() => {
    if (typeof window === 'undefined') return '';
    try {
      const compact = {
        id: exam.id,
        title: exam.title,
        subject: exam.subject,
        studentClass: exam.studentClass,
        totalScore: exam.totalScore,
        questions: exam.questions,
      };
      const bytes = new TextEncoder().encode(JSON.stringify(compact));
      let binary = '';
      bytes.forEach((b) => {
        binary += String.fromCharCode(b);
      });
      const encoded = btoa(binary);
      return `${window.location.origin}${window.location.pathname}#import=${encodeURIComponent(encoded)}`;
    } catch {
      return '';
    }
  }, [exam]);

  useEffect(() => {
    if (!isOpen || !shareUrl) return;
    let active = true;
    QRCode.toDataURL(shareUrl, {
      width: 260,
      margin: 2,
      color: { dark: '#0f172a', light: '#ffffff' },
      errorCorrectionLevel: 'L',
    })
      .then((url) => {
        if (active) setQrUrl(url);
      })
      .catch(() => {
        if (active) setQrUrl('');
      });
    return () => {
      active = false;
    };
  }, [isOpen, shareUrl]);

  if (!isOpen) return null;

  const handleCopy = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      onNotify('Link da prova copiado!', 'success');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      onNotify('Não foi possível copiar automaticamente.', 'warning');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-xl max-w-md w-full p-6 border border-slate-200 space-y-5">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <Smartphone className="w-5 h-5 text-indigo-600" />
            <h2 className="text-base font-bold text-slate-900">Abrir Prova no Celular</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela"
            className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="text-xs text-slate-600 leading-relaxed">
          Sem precisar de senha ou conta Google: aponte a câmera do celular para este QR Code para
          carregar <strong>{exam.title}</strong> ({exam.id}) com todo o gabarito pronto para
          corrigir.
        </p>

        <div className="flex flex-col items-center justify-center bg-slate-50 border border-slate-200 rounded-xl p-5">
          {qrUrl ? (
            <img
              src={qrUrl}
              alt={`QR Code para abrir ${exam.title} no celular`}
              className="w-56 h-56 rounded-lg bg-white p-2 border border-slate-200"
            />
          ) : (
            <div className="w-56 h-56 flex items-center justify-center text-slate-400">
              <QrCode className="w-10 h-10" />
            </div>
          )}
          <span className="text-xs font-mono font-semibold text-slate-600 mt-3">
            {exam.id} · {exam.questions.length} questões
          </span>
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={handleCopy}
            className="flex-1 py-2.5 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
          >
            {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
            <span>{copied ? 'Link Copiado' : 'Copiar Link (WhatsApp / E-mail)'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
