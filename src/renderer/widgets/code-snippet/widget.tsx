import { ReactComponent, WidgetReactComponentProps } from '@/widgets/appModules';
import styles from './widget.module.scss';
import { Settings } from './settings';
import { runSvg } from './icons';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import clsx from 'clsx';
import hljs from 'highlight.js';
import 'highlight.js/styles/github-dark.css';

const dataKey = 'code';

const langMap: Record<string, string> = {
  typescript: 'typescript',
  javascript: 'javascript',
  python: 'python',
  rust: 'rust',
  go: 'go',
  sql: 'sql',
  bash: 'bash',
  powershell: 'powershell',
  json: 'json',
  yaml: 'yaml',
  html: 'html',
  css: 'css',
  csharp: 'csharp',
  java: 'java',
};

function WidgetComp(props: WidgetReactComponentProps<Settings>) {
  const {dataStorage, clipboard, snippetRunner} = props.widgetApi;
  const {settings, widgetApi} = props;
  const [isLoaded, setIsLoaded] = useState(false);
  const [code, setCode] = useState('');
  const [isEditing, setIsEditing] = useState(true);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  // the current code was last written by an AI client over MCP (B007 record)
  const [isMcpWritten, setIsMcpWritten] = useState(false);
  // Run was clicked on MCP-written code: waiting for "Run anyway"
  const [isConfirmingRun, setIsConfirmingRun] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);

  const interpreter = settings.interpreter.trim() !== ''
    ? settings.interpreter.trim()
    : snippetRunner.getDefaultInterpreter(settings.language);

  useEffect(() => {
    (async () => {
      const loaded = await dataStorage.getText(dataKey);
      if (loaded !== undefined) {
        setCode(loaded);
      }
      setIsLoaded(true);
    })();
  }, [dataStorage]);

  const saveCode = useCallback(async (val: string) => {
    setCode(val);
    await dataStorage.setText(dataKey, val);
  }, [dataStorage]);

  const handleCopy = useCallback(async () => {
    await clipboard.writeText(code);
  }, [clipboard, code]);

  // fails closed: an unanswered lookup counts as MCP-written
  const checkMcpWritten = useCallback(async (text: string) => {
    try {
      return await snippetRunner.isCodeWrittenByMcp(text);
    } catch {
      return true;
    }
  }, [snippetRunner]);

  useEffect(() => {
    let cancelled = false;
    if (isLoaded) {
      // any edit of the code ends a pending confirmation
      setIsConfirmingRun(false);
      (async () => {
        const written = await checkMcpWritten(code);
        if (!cancelled) {
          setIsMcpWritten(written);
        }
      })();
    }
    return () => {
      cancelled = true;
    };
  }, [isLoaded, code, checkMcpWritten]);

  const runNow = useCallback(async () => {
    setIsConfirmingRun(false);
    setRunError(null);
    const res = await snippetRunner.run(code, settings.language, settings.interpreter);
    if (!res.ok) {
      setRunError(res.error);
    }
  }, [snippetRunner, code, settings.language, settings.interpreter]);

  const handleRun = useCallback(async () => {
    // asked again at click time: the indicator's lookup may still be pending
    const written = await checkMcpWritten(code);
    setIsMcpWritten(written);
    if (written) {
      setRunError(null);
      setIsConfirmingRun(true);
      return;
    }
    await runNow();
  }, [checkMcpWritten, code, runNow]);

  const canRun = code.trim() !== '' && interpreter !== undefined;
  const runTitle = interpreter === undefined
    ? `Run: no default interpreter for ${settings.language}, set one in the widget settings`
    : code.trim() === '' ? 'Run (the snippet is empty)' : `Run with ${interpreter}`;

  useEffect(() => {
    if (isLoaded) {
      widgetApi.updateActionBar([
        {
          id: 'EDIT',
          title: isEditing ? 'View Highlighted' : 'Edit',
          enabled: true,
          icon: '',
          doAction: async () => setIsEditing(prev => !prev),
        },
        {
          id: 'COPY',
          title: 'Copy to Clipboard',
          enabled: !!code,
          icon: '',
          doAction: async () => handleCopy(),
        },
        {
          id: 'RUN',
          title: runTitle,
          enabled: canRun,
          icon: runSvg,
          doAction: async () => handleRun(),
        },
      ]);
    }
  }, [isLoaded, code, handleCopy, widgetApi, isEditing, canRun, runTitle, handleRun]);

  const highlightedHtml = useMemo(() => {
    if (!code) {
      return '';
    }
    const lang = langMap[settings.language] || 'plaintext';
    try {
      const result = hljs.highlight(code, { language: lang });
      return result.value;
    } catch {
      return code.replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }
  }, [code, settings.language]);

  const lineCount = code.split('\n').length;
  const lineNumbers = Array.from({ length: lineCount }, (_, i) => i + 1);

  if (!isLoaded) {
    return <div className={styles['empty-state']}>Loading Code Snippet...</div>;
  }

  return (
    <div className={styles['viewport']}>
      {isConfirmingRun ? (
        <div className={clsx(styles['run-banner'], styles['run-banner-warn'])} role="alertdialog" aria-label="Run AI-written code?">
          <span>
            This code, or its language, was last changed by an AI client (over MCP) and the code was not
            edited in Freeter since. Run it with {interpreter}?
          </span>
          <button type="button" onClick={() => void runNow()}>Run anyway</button>
          <button type="button" onClick={() => setIsConfirmingRun(false)}>Cancel</button>
        </div>
      ) : isMcpWritten && code !== '' ? (
        <div className={styles['run-banner']} role="status">
          Code or language last changed by an AI client (over MCP), code not edited in Freeter since. Review it before running.
        </div>
      ) : null}
      {runError !== null && (
        <div className={clsx(styles['run-banner'], styles['run-banner-error'])} role="alert">
          {runError}
          <button type="button" aria-label="Dismiss" onClick={() => setRunError(null)}>×</button>
        </div>
      )}
      <div className={styles['editor-area']}>
        {settings.showLineNumbers && (
          <div className={styles['line-numbers']}>
            {lineNumbers.map(n => <div key={n} className={styles['line-num']}>{n}</div>)}
          </div>
        )}
        {isEditing ? (
          <textarea
            ref={textareaRef}
            className={clsx(styles['code-input'], settings.wrapLines && styles['wrap'])}
            value={code}
            onChange={e => saveCode(e.target.value)}
            placeholder="// Type or paste your code here..."
            spellCheck={false}
          />
        ) : (
          <div
            className={clsx(styles['highlighted-code'], settings.wrapLines && styles['wrap'])}
            onClick={() => setIsEditing(true)}
          >
            <pre><code dangerouslySetInnerHTML={{ __html: highlightedHtml }} /></pre>
          </div>
        )}
      </div>
    </div>
  );
}

export const widgetComp: ReactComponent<WidgetReactComponentProps<Settings>> = {
  type: 'react',
  Comp: WidgetComp
}
