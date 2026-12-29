window.__ModuleLoader__.load({
  id: '@kaczev/dsh-sweeper',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const namespace = 'dshSweeper';
    const configSlot = 'plugins.bundle.config';
    const messages = {
      zh: {
        remove: '删除会话', removeTitle: '永久删除此会话？', untitled: '未命名会话',
        scope: '此会话、下属子会话和侧聊将永久删除，无法恢复。正在执行的任务会停止。',
        confirmRemove: '永久删除', stopRemove: '停止并删除', removing: '正在删除…',
        protectedSession: '主对话受保护。请先检查 Life Pipline 主对话设置。',
        occupied: '对话仍被占用，请稍后重试。', missing: '找不到这条对话，请刷新列表。',
        childSession: '无法单独删除这个子会话。', unsupported: '当前存储不支持删除。',
        deleteFailed: '无法确认删除结果，请刷新列表后再试。',
        storage: '对话总占用', storageHelp: '按存储后端提供的会话记录大小统计，不含附件与缓存。', activityPending: '正在后台核对对话活动时间；核对完成前不会自动判断闲置。',
        activityError: '暂时未能核对对话活动时间。清扫器会稍后重试。', retryActivity: '重试核对',
        activityRetrying: '正在重试核对对话活动时间。', activityComplete: '对话活动时间核对完成。',
        unmeasured: '另有 {count} 条对话未能测量。', activity: '近 7 天清扫记录',
        range: '{first} 至 {last}', summary: '近 7 天合计', daily: '每日清扫体积',
        archived: '归档', deleted: '删除', today: '今天', todayDate: '{date}（今天）',
        point: '{date}，归档 {archive}，删除 {deletion}',
        chartHelp: '统计清扫器已完成且测得体积的动作。归档不会腾出空间，删除量按对话记录大小计。',
        empty: '近 7 天没有可显示的清扫体积。', rules: '自动清扫规则',
        archive: '自动归档', archiveHelp: '对话闲置满设定天数后归档，跳过置顶或仍在使用的对话。',
        delete: '自动删除', deleteHelp: '手动或自动归档的对话，归档满设定天数后永久删除。',
        legacyHelp: '未记录归档时间的对话，从清扫器首次确认其已归档时起算。若停用期间的归档状态无法核实，则重新计时。',
        timing: '每一天按 24 小时计。DSH 启动后及每 60 秒检查一次，已到期的对话也会处理。',
        deleteUnavailable: '当前存储后端不支持自动删除。',
        deletionSaveUnavailable: '当前存储后端不支持自动删除。请关闭自动删除后再保存。',
        confirmationRequired: '请再次保存并确认删除规则。',
        invalidSettings: '设置未通过校验。请检查输入后重新保存。',
        statsIncomplete: '清扫或统计更新未能完成。页面可能显示上次的统计。',
        archiveInput: '闲置满多少天后归档', deleteInput: '归档满多少天后删除',
        idleFor: '闲置满', archivedFor: '归档满', days: '天', on: '开启', off: '关闭',
        save: '保存设置', saving: '正在保存…', saved: '设置已保存。',
        ready: '更改规则后，需要保存才会生效。', dirty: '有未保存的改动。',
        invalidDays: '请输入 {min} 到 {max} 之间的整数天数。',
        loading: '正在读取清扫设置和统计…', loadFailed: '未能读取清扫设置。', retry: '重新读取',
        saveFailed: '保存失败，修改仍在当前页面。', checking: '正在核对保存结果…',
        unconfirmed: '无法确认保存结果。重新读取设置后再继续。',
        conflict: '设置已在另一处更改。重新读取会丢弃当前页面未保存的改动。',
        enableDelete: '启用自动删除？', shortenDelete: '缩短自动删除期限？',
        enableMessage: '符合条件的对话将在归档满 {days} 天后永久删除，包含手动归档的对话。已经到期的对话可能在下次清扫时被删除。',
        shortenMessage: '期限从 {previous} 天缩短至 {days} 天。已达到新期限的对话可能在下次清扫时被永久删除。',
        permanent: '永久删除后无法恢复。', cancel: '取消', enableSave: '启用并保存', shortenSave: '缩短并保存',
      },
      en: {
        remove: 'Delete session', removeTitle: 'Permanently delete this session?', untitled: 'Untitled session',
        scope: 'This will stop running tasks and permanently delete the conversation, its subagent conversations and side chats. This cannot be undone.',
        confirmRemove: 'Delete permanently', stopRemove: 'Stop and delete', removing: 'Deleting…',
        protectedSession: 'The main conversation is protected. Check your Life Pipline settings.',
        occupied: 'This conversation is still in use. Try again later.', missing: 'Conversation not found. Refresh the list.',
        childSession: 'This subagent conversation cannot be deleted separately.', unsupported: 'This storage backend does not support deletion.',
        deleteFailed: 'Could not confirm deletion. Refresh the list before trying again.',
        storage: 'Conversation storage', storageHelp: 'Based on session sizes reported by the storage backend; excludes attachments and caches.', activityPending: 'Checking conversation activity in the background; idle status will be available when the check finishes.',
        activityError: 'Conversation activity could not be checked yet. Sweeper will try again later.', retryActivity: 'Retry activity check',
        activityRetrying: 'Retrying the conversation activity check.', activityComplete: 'Conversation activity check complete.',
        unmeasured: '{count} conversations could not be measured.', activity: 'Cleanup over the past 7 days',
        range: '{first} to {last}', summary: 'Seven-day totals', daily: 'Daily cleanup volume',
        archived: 'Archived', deleted: 'Deleted', today: 'Today', todayDate: '{date} (today)',
        point: '{date}, archived {archive}, deleted {deletion}',
        chartHelp: 'Volumes cover measured actions completed by Sweeper. Archiving keeps the files. Deletion volume is the size of the conversation logs.',
        empty: 'No measured cleanup volume in the past 7 days.', rules: 'Automatic cleanup rules',
        archive: 'Automatic archiving', archiveHelp: 'Archive idle conversations after this period. Pinned conversations and conversations in use are skipped.',
        delete: 'Automatic deletion', deleteHelp: 'Permanently delete conversations after this period, whether archived manually or automatically.',
        legacyHelp: 'If the archive date was not recorded, counting begins when Sweeper first sees the conversation in the archive. The count restarts if Sweeper cannot verify its archive status while the plugin was disabled.',
        timing: 'A day is 24 hours. Sweeper checks at startup and every 60 seconds, including for conversations that are already due.',
        deleteUnavailable: 'Automatic deletion is unavailable for the current storage backend.',
        deletionSaveUnavailable: 'Automatic deletion is unavailable for the current storage backend. Turn it off before saving.',
        confirmationRequired: 'Save again to confirm the deletion rule.',
        invalidSettings: 'These settings could not be applied. Check the values and save again.',
        statsIncomplete: 'Cleanup or the statistics update failed. The page may show figures from a previous update.',
        archiveInput: 'Number of idle days before archiving', deleteInput: 'Number of archived days before deletion',
        idleFor: 'Idle for', archivedFor: 'Archived for', days: 'days', on: 'On', off: 'Off',
        save: 'Save settings', saving: 'Saving…', saved: 'Settings saved.',
        ready: 'Save your changes to apply them.', dirty: 'You have unsaved changes.',
        invalidDays: 'Enter a whole number of days from {min} to {max}.',
        loading: 'Loading cleanup settings and statistics…', loadFailed: 'Could not read cleanup settings.', retry: 'Reload settings',
        saveFailed: 'Could not save settings. Your changes are still on this page.', checking: 'Checking whether settings were saved…',
        unconfirmed: 'Could not confirm the save. Reload settings before continuing.',
        conflict: 'Settings changed elsewhere. Reloading will discard your unsaved changes.',
        enableDelete: 'Enable automatic deletion?', shortenDelete: 'Shorten automatic deletion retention?',
        enableMessage: 'Eligible conversations, including manual archives, will be permanently deleted after {days} archived days. Conversations that already qualify may be deleted in the next cleanup.',
        shortenMessage: 'Retention changes from {previous} to {days} days. Conversations that already meet the new limit may be permanently deleted in the next cleanup.',
        permanent: 'Permanent deletion cannot be undone.', cancel: 'Cancel', enableSave: 'Enable and save', shortenSave: 'Shorten and save',
      },
    };

    const css = `
      .dsweeper {
        --sweep-ink: var(--dsw-alias-label-primary);
        --sweep-muted: var(--dsw-alias-label-secondary);
        --sweep-border: var(--dsw-alias-border-l2);
        --sweep-grid: var(--dsw-alias-border-l2);
        --sweep-surface: var(--dsw-alias-bg-layer-1);
        --sweep-archive: color-mix(in srgb, var(--dsw-alias-state-success-primary) 76%, var(--sweep-ink));
        --sweep-delete: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 76%, var(--sweep-ink));
        --sweep-danger: var(--dsw-alias-state-error-primary);
        --sweep-primary: var(--dsw-alias-button-primary-fill);
        --sweep-on-primary: var(--dsw-alias-label-primary-foreground);
        --sweep-hover: var(--dsw-alias-interactive-bg-hover);
        --sweep-focus: var(--dsw-alias-state-business-primary);
        container-type: inline-size;
        min-inline-size: 0;
        max-inline-size: 840px;
        color: var(--sweep-ink);
        font: inherit;
        font-size: 14px;
        line-height: 1.5;
      }
      .dsweeper *, .dsweeper *::before, .dsweeper *::after { box-sizing: border-box; }
      .dsweeper :where(h2,p,dl,dd,figure,fieldset) { margin: 0; }
      .dsweeper :where(button,input) { font: inherit; }
      .dsweeper :where(button,input):focus-visible { outline: 2px solid var(--sweep-focus); outline-offset: 2px; }
      .dsweeper :where(button) { cursor: pointer; }
      .dsweeper :where(button):disabled { cursor: default; opacity: .55; }
      .dsweeper .sweep-small { color: var(--sweep-muted); font-size: 12px; }
      .dsweeper .sweep-num { font-variant-numeric: tabular-nums; }
      .dsweeper .sweep-section { padding-block: 24px; border-block-end: 1px solid var(--sweep-border); }
      .dsweeper .sweep-section:last-of-type { border-block-end: 0; padding-block-end: 0; }
      .dsweeper h2 { font-size: 16px; font-weight: 660; line-height: 24px; }
      .dsweeper .sweep-storage { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 8px 24px; }
      .dsweeper .sweep-storage .sweep-small { margin-block-start: 4px; }
      .dsweeper .sweep-total { font-size: 28px; font-weight: 700; line-height: 32px; white-space: nowrap; }
      .dsweeper .sweep-total span { color: var(--sweep-muted); font-size: 14px; font-weight: 550; }
      .dsweeper .sweep-head { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 4px 16px; }
      .dsweeper .sweep-chart { margin-block-start: 12px; }
      .dsweeper .sweep-legend, .dsweeper .sweep-detail { display: flex; flex-wrap: wrap; gap: 4px 16px; align-items: baseline; }
      .dsweeper .sweep-legend { margin-block-end: 12px; }
      .dsweeper .sweep-series { display: flex; align-items: baseline; gap: 4px; }
      .dsweeper .sweep-series dd { color: var(--sweep-ink); font-weight: 660; white-space: nowrap; }
      .dsweeper .sweep-series i { display: inline-block; inline-size: 10px; block-size: 10px; margin-inline-end: 6px; border-radius: 2px; vertical-align: middle; }
      .dsweeper .sweep-archived { --sweep-series: var(--sweep-archive); }
      .dsweeper .sweep-deleted {
        --sweep-series: var(--sweep-delete);
        --sweep-stripe: var(--sweep-surface);
        --sweep-pattern: repeating-linear-gradient(135deg, transparent 0 3px, var(--sweep-stripe) 3px 4px);
      }
      .dsweeper :where(.sweep-series i, .sweep-bar) { background-color: var(--sweep-series); background-image: var(--sweep-pattern, none); }
      .dsweeper .sweep-graph { --sweep-plot-height: 112px; display: grid; grid-template-columns: 64px minmax(0, 1fr); }
      .dsweeper .sweep-axis, .dsweeper .sweep-plot { position: relative; min-inline-size: 0; }
      .dsweeper .sweep-axis span { position: absolute; inset-inline-end: 8px; inset-block-start: calc(var(--sweep-plot-height) * var(--sweep-tick)); transform: translateY(-50%); white-space: nowrap; }
      .dsweeper .sweep-lines { position: absolute; inset: 0 0 auto; block-size: var(--sweep-plot-height); pointer-events: none; }
      .dsweeper .sweep-lines i { position: absolute; inset: calc(100% * var(--sweep-tick)) 0 auto; border-block-start: 1px solid var(--sweep-grid); }
      .dsweeper .sweep-dates { position: relative; display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); }
      .dsweeper .sweep-day { padding: 0; min-inline-size: 0; display: grid; grid-template-rows: var(--sweep-plot-height) 32px; color: var(--sweep-muted); background: transparent; border: 0; border-radius: 4px; }
      .dsweeper .sweep-day:focus-visible { outline-offset: -2px; }
      .dsweeper .sweep-day:hover, .dsweeper .sweep-day[aria-pressed=true] { background: var(--sweep-hover); }
      .dsweeper .sweep-bars { display: flex; align-items: end; justify-content: center; gap: 3px; padding-inline: 2px; }
      .dsweeper .sweep-bar { inline-size: min(20px, 36%); block-size: var(--sweep-size); border-radius: 3px 3px 0 0; }
      .dsweeper .sweep-bar[data-positive=true] { min-block-size: 1px; }
      .dsweeper .sweep-day-label { padding-block-start: 4px; white-space: nowrap; }
      .dsweeper .sweep-day[aria-pressed=true] .sweep-day-label { color: var(--sweep-ink); font-weight: 680; }
      .dsweeper .sweep-detail { margin-block-start: 8px; padding: 8px; border: 1px solid var(--sweep-border); border-radius: 6px; background: var(--sweep-surface); }
      .dsweeper .sweep-detail strong { color: var(--sweep-ink); }
      .dsweeper figcaption { margin-block-start: 8px; }
      .dsweeper .sweep-fields { border: 0; padding: 0; min-inline-size: 0; }
      .dsweeper .sweep-rule { display: grid; grid-template-columns: minmax(0, 1fr) auto auto; align-items: center; gap: 8px 16px; padding-block: 12px; border-block-end: 1px solid var(--sweep-border); }
      .dsweeper .sweep-rule-title { font-weight: 660; }
      .dsweeper .sweep-rule-help { margin-block-start: 4px; }
      .dsweeper .sweep-threshold { display: flex; align-items: center; gap: 8px; white-space: nowrap; }
      .dsweeper .sweep-threshold input { inline-size: 72px; block-size: 36px; min-inline-size: 0; padding: 4px 8px; border: 1px solid var(--sweep-border); border-radius: 6px; background: var(--sweep-surface); color: var(--sweep-ink); }
      .dsweeper .sweep-threshold input[aria-invalid=true] { border-color: var(--sweep-danger); }
      .dsweeper .sweep-error { color: var(--sweep-danger); }
      .dsweeper .sweep-field-error { grid-column: 1 / -1; font-size: 12px; }
      .dsweeper .sweep-switch { display: inline-flex; align-items: center; justify-content: end; gap: 8px; min-block-size: 36px; min-inline-size: 72px; cursor: pointer; }
      .dsweeper .sweep-switch input { appearance: none; position: relative; inline-size: 36px; block-size: 22px; margin: 0; flex: none; border: 1px solid var(--sweep-muted); border-radius: 99px; background: var(--sweep-surface); cursor: inherit; }
      .dsweeper .sweep-switch input::before { content: ''; position: absolute; inset: 3px auto auto 3px; inline-size: 14px; block-size: 14px; border-radius: 50%; background: var(--sweep-muted); }
      .dsweeper .sweep-switch input:checked { background: var(--sweep-primary); border-color: var(--sweep-primary); }
      .dsweeper .sweep-switch input:checked::before { inset-inline-start: 17px; background: var(--sweep-on-primary); }
      .dsweeper .sweep-switch input:disabled { opacity: .55; cursor: default; }
      .dsweeper .sweep-actions { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 8px 16px; padding-block: 12px; }
      .dsweeper .sweep-actions p { flex: 1 1 160px; }
      .dsweeper .sweep-button { min-block-size: 36px; padding: 4px 12px; border: 1px solid var(--sweep-border); border-radius: 6px; background: var(--sweep-surface); color: var(--sweep-ink); font-weight: 630; }
      .dsweeper .sweep-button:enabled:hover { text-decoration: underline; text-underline-offset: .15em; }
      .dsweeper .sweep-primary { border-color: var(--sweep-primary); background: var(--sweep-primary); color: var(--sweep-on-primary); }
      .dsweeper .sweep-danger { border-color: var(--sweep-danger); color: var(--sweep-danger); }
      .dsweeper dialog { inline-size: min(420px, calc(100% - 32px)); padding: 16px; border: 1px solid var(--sweep-border); border-radius: 8px; background: var(--sweep-surface); color: var(--sweep-ink); }
      .dsweeper dialog::backdrop { background: color-mix(in srgb, var(--sweep-ink) 30%, transparent); }
      .dsweeper dialog p { margin-block-start: 8px; }
      .dsweeper .sweep-dialog-actions { display: flex; flex-wrap: wrap; justify-content: end; gap: 8px; margin-block-start: 16px; }
      @container (max-width: 510px) {
        .dsweeper .sweep-rule { grid-template-columns: minmax(0, 1fr) auto; }
        .dsweeper .sweep-rule-copy { grid-column: 1 / -1; }
      }
      @container (max-width: 420px) {
        .dsweeper .sweep-section { padding-block: 16px; }
        .dsweeper .sweep-storage { grid-template-columns: minmax(0, 1fr); }
        .dsweeper .sweep-graph { grid-template-columns: 60px minmax(0, 1fr); }
        .dsweeper .sweep-day:nth-child(even) .sweep-day-label { visibility: hidden; }
      }
      @media (forced-colors: active) {
        .dsweeper :where(.sweep-series i, .sweep-bar) { forced-color-adjust: none; }
        .dsweeper .sweep-archived, .dsweeper .sweep-deleted { --sweep-series: CanvasText; --sweep-stripe: Canvas; }
        .dsweeper .sweep-switch input { appearance: auto; }
        .dsweeper .sweep-switch input::before { display: none; }
      }
    `;

    const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB', 'PiB', 'EiB'];
    const minDays = 1;
    const maxDays = 3650;
    const validDays = (days) => Number.isSafeInteger(days) && days >= minDays && days <= maxDays;
    const measured = (bytes) => Number.isSafeInteger(bytes) && bytes >= 0;
    const parseDate = (value) => new Date(`${value}T00:00:00Z`);
    const validDate = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value) &&
      Number.isFinite(parseDate(value).getTime()) && parseDate(value).toISOString().startsWith(value);
    const sameConfig = (before, after) => before.archiveOn === after.archiveOn && before.archiveDays === after.archiveDays && before.deleteOn === after.deleteOn && before.deleteDays === after.deleteDays;
    const requiresConfirmation = (before, after) => after.deleteOn && (!before.deleteOn || after.deleteDays < before.deleteDays);
    const toDraft = (config) => ({ ...config, archiveDays: String(config.archiveDays), deleteDays: String(config.deleteDays) });

    function normalizeDraft(draft, saved) {
      function threshold(rule) {
        const days = Number(draft[rule + 'Days']);
        return validDays(days) || draft[rule + 'On'] ? days : saved[rule + 'Days'];
      }
      return { ...draft, archiveDays: threshold('archive'), deleteDays: threshold('delete') };
    }

    function isSnapshot(value) {
      const config = value?.config;
      if (!config || typeof config.archiveOn !== 'boolean' || typeof config.deleteOn !== 'boolean' ||
           !validDays(config.archiveDays) || !validDays(config.deleteDays) || !measured(value.totalBytes) ||
           !measured(value.unmeasured) || !measured(value.sessionCount) || value.unmeasured > value.sessionCount ||
           typeof value.deleteAvailable !== 'boolean' || typeof value.activityPending !== 'boolean' ||
           typeof value.activityError !== 'boolean' ||
           (value.archiveEligible !== null && !measured(value.archiveEligible)) ||
           (value.deleteEligible !== null && !measured(value.deleteEligible)) ||
           !Array.isArray(value.days) || value.days.length !== 7) return false;
      return value.days.every((day, index) => day && typeof day.date === 'string' && validDate(day.date) &&
        measured(day.archiveBytes) && measured(day.deleteBytes) && (index === 0 || day.date > value.days[index - 1].date));
    }

    async function readSnapshot(signal, { payload, retryActivity = false } = {}) {
      const query = retryActivity ? '?retryActivity=1' : '';
      const response = await fetch(`./api/dsh-sweeper/settings${query}`, {
        cache: 'no-store', credentials: 'same-origin', redirect: 'error', signal,
        ...(payload ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) } : {}),
      });
      if (!response.ok) {
        const detail = await response.json().catch(() => null);
        throw Object.assign(new Error(`Settings request failed: HTTP ${response.status}`), { status: response.status, code: detail?.error });
      }
      const snapshot = await response.json();
      if (!isSnapshot(snapshot)) throw new Error('Invalid cleanup snapshot');
      return snapshot;
    }

    function byteUnit(bytes) {
      return Math.max(0, units.findLastIndex((_, index) => bytes >= 1024 ** index));
    }

    function byteParts(bytes, locale) {
      const unit = byteUnit(bytes);
      const value = bytes / 1024 ** unit;
      const amount = Intl.NumberFormat(locale, { maximumFractionDigits: value < 10 && unit ? 2 : unit ? 1 : 0 }).format(value);
      return [amount, units[unit]];
    }

    const formatBytes = (bytes, locale) => byteParts(bytes, locale).join(' ');
    const chartPeak = (max) => {
      if (!max) return 0;
      const step = 2 ** Math.max(0, Math.ceil(Math.log2(max / 4)));
      return step * 4;
    };

    function chartAxis(peak, locale) {
      const unit = byteUnit(peak / 4);
      return Array.from({ length: 5 }, (_, index) => {
        const value = Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(peak * (1 - index / 4) / 1024 ** unit);
        return { at: index / 4, text: index === 0 ? `${value} ${units[unit]}` : value };
      });
    }

    function series(kind, label, bytes, locale) {
      return h('div', { className: `sweep-series sweep-${kind}` },
        h('dt', null, h('i', { 'aria-hidden': true }), label), h('dd', null, formatBytes(bytes, locale)));
    }

    function Activity({ days, t, locale }) {
      const heading = React.useId();
      const [selectedDate, chooseDate] = React.useState(null);
      // The host has already chosen each date's calendar day. Preserve it across client time zones.
      const shortDate = Intl.DateTimeFormat(locale, { month: 'numeric', day: 'numeric', timeZone: 'UTC' });
      const longDate = Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric', timeZone: 'UTC' });
      const today = days.at(-1);
      const chosen = days.find((day) => day.date === selectedDate) ?? today;
      const dayTitle = (day) => {
        const date = longDate.format(parseDate(day.date));
        return day === today ? t('todayDate', { date }) : date;
      };
      const totals = days.reduce((sum, day) => [sum[0] + day.archiveBytes, sum[1] + day.deleteBytes], [0, 0]);
      const peak = chartPeak(Math.max(0, ...days.map((day) => Math.max(day.archiveBytes, day.deleteBytes))));
      const ticks = peak ? chartAxis(peak, locale) : [{ at: 1, text: '0 B' }];
      const bar = (kind, bytes) => h('span', {
        className: `sweep-bar sweep-${kind}`, 'data-positive': bytes > 0,
        style: { '--sweep-size': `${peak ? bytes / peak * 100 : 0}%` },
      });

      return h('section', { className: 'sweep-section', 'aria-labelledby': heading },
        h('div', { className: 'sweep-head' },
          h('h2', { id: heading }, t('activity')),
          today && h('p', { className: 'sweep-small sweep-num' }, t('range', {
            first: longDate.format(parseDate(days[0].date)), last: longDate.format(parseDate(today.date)),
          }))),
        h('figure', { className: 'sweep-chart', 'aria-labelledby': heading },
          h('dl', { className: 'sweep-legend sweep-small sweep-num', 'aria-label': t('summary') },
            series('archived', t('archived'), totals[0], locale), series('deleted', t('deleted'), totals[1], locale)),
          today && h('div', { className: 'sweep-graph' },
            h('div', { className: 'sweep-axis sweep-small sweep-num', 'aria-hidden': true },
              ticks.map(({ at, text }) => h('span', { key: at, style: { '--sweep-tick': at } }, text))),
            h('div', { className: 'sweep-plot' },
              h('div', { className: 'sweep-lines', 'aria-hidden': true },
                ticks.map(({ at }) => h('i', { key: at, style: { '--sweep-tick': at } }))),
              h('div', { className: 'sweep-dates sweep-num', role: 'group', 'aria-label': t('daily') },
                days.map((day) => h('button', {
                  className: 'sweep-day', type: 'button', key: day.date, 'aria-pressed': chosen === day,
                  'aria-label': t('point', { date: dayTitle(day), archive: formatBytes(day.archiveBytes, locale), deletion: formatBytes(day.deleteBytes, locale) }),
                  onClick: () => chooseDate(day.date),
                }, h('span', { className: 'sweep-bars', 'aria-hidden': true }, bar('archived', day.archiveBytes), bar('deleted', day.deleteBytes)),
                h('span', { className: 'sweep-day-label sweep-small' }, day === today ? t('today') : shortDate.format(parseDate(day.date)))))))),
          chosen && h('div', { className: 'sweep-detail sweep-small sweep-num' },
            h('strong', null, dayTitle(chosen)),
            h('dl', { className: 'sweep-series' }, series('archived', t('archived'), chosen.archiveBytes, locale)),
            h('dl', { className: 'sweep-series' }, series('deleted', t('deleted'), chosen.deleteBytes, locale))),
          h('figcaption', { className: 'sweep-small' }, peak ? t('chartHelp') : `${t('empty')} ${t('chartHelp')}`)));
    }

    function Rule({ rule, draft, update, t, locale, unavailable, validate }) {
      const id = React.useId();
      const daysKey = rule + 'Days';
      const onKey = rule + 'On';
      const enabled = draft[onKey];
      const invalid = validate && enabled && !validDays(Number(draft[daysKey]));
      const desc = `${id}-help${rule === 'delete' && !unavailable ? ` ${id}-legacy` : ''}`;
      const numberFormat = Intl.NumberFormat(locale);
      return h('div', { className: 'sweep-rule' },
        h('div', { className: 'sweep-rule-copy' },
          h('p', { className: 'sweep-rule-title', id: `${id}-title` }, t(rule)),
          h('p', { className: 'sweep-rule-help sweep-small', id: `${id}-help` }, t(rule + 'Help'), unavailable && ` ${t('deleteUnavailable')}`),
          rule === 'delete' && !unavailable && h('p', { className: 'sweep-rule-help sweep-small', id: `${id}-legacy` }, t('legacyHelp'))),
        h('label', { className: 'sweep-threshold sweep-small' },
          h('span', null, t(rule === 'archive' ? 'idleFor' : 'archivedFor')),
          h('input', {
            className: 'sweep-num', type: 'number', min: minDays, max: maxDays, step: 1, value: draft[daysKey], disabled: unavailable,
            required: enabled, 'aria-label': t(rule + 'Input'), 'aria-describedby': `${desc}${invalid ? ` ${id}-error` : ''}`, 'aria-invalid': invalid || undefined,
            onChange: (event) => update(daysKey, event.target.value),
          }), h('span', null, t('days'))),
        h('label', { className: 'sweep-switch sweep-small' },
          h('input', {
            type: 'checkbox', role: 'switch', checked: enabled, disabled: unavailable && !enabled,
            'aria-checked': enabled, 'aria-labelledby': `${id}-title`, 'aria-describedby': desc,
            onChange: (event) => update(onKey, event.target.checked),
          }), h('span', { 'aria-hidden': true }, t(enabled ? 'on' : 'off'))),
        invalid && h('p', { className: 'sweep-field-error sweep-error', id: `${id}-error`, role: 'alert' },
          t('invalidDays', { min: numberFormat.format(minDays), max: numberFormat.format(maxDays) })));
    }

    function DeleteDialog({ pending, onClose, onConfirm, t }) {
      const dialog = React.useRef(null);
      const id = React.useId();
      React.useEffect(() => {
        const element = dialog.current;
        if (pending && !element.open) {
          element.showModal();
          element.querySelector('button')?.focus();
        }
        if (!pending && element.open) element.close();
      }, [pending]);
      const shortening = pending?.baseConfig.deleteOn;
      return h('dialog', {
        ref: dialog, 'aria-labelledby': `${id}-title`, 'aria-describedby': `${id}-message ${id}-timing ${id}-legacy ${id}-permanent`,
        onCancel: (event) => { event.preventDefault(); onClose(); },
      }, pending && h(React.Fragment, null,
        h('h2', { id: `${id}-title` }, t(shortening ? 'shortenDelete' : 'enableDelete')),
        h('p', { id: `${id}-message` }, t(shortening ? 'shortenMessage' : 'enableMessage', { days: pending.config.deleteDays, previous: pending.baseConfig.deleteDays })),
        h('p', { id: `${id}-timing`, className: 'sweep-small' }, t('timing')),
        h('p', { id: `${id}-legacy`, className: 'sweep-small' }, t('legacyHelp')),
        h('p', { id: `${id}-permanent`, className: 'sweep-small' }, t('permanent')),
        h('div', { className: 'sweep-dialog-actions' },
          h('button', { type: 'button', className: 'sweep-button', onClick: onClose, autoFocus: true }, t('cancel')),
          h('button', { type: 'button', className: 'sweep-button sweep-danger', onClick: () => onConfirm(pending) }, t(shortening ? 'shortenSave' : 'enableSave')))));
    }

    function Settings({ t }) {
      const [snapshot, setSnapshot] = React.useState(null);
      const [draft, setDraft] = React.useState(null);
      const [pending, setPending] = React.useState(null);
      const [status, setStatus] = React.useState('loading');
      const [validate, setValidate] = React.useState(false);
      const [busy, setBusy] = React.useState(true);
      const inFlight = React.useRef(null);
      const pollInFlight = React.useRef(null);
      const retryRequested = React.useRef(false);
      const unconfirmedSave = React.useRef(null);
      const activityStatusNode = React.useRef(null);
      const focusStatusAfterRetry = React.useRef(false);
      const [activityStatus, setActivityStatus] = React.useState('checking');
      const [activityPollKey, setActivityPollKey] = React.useState(0);
      const draftRef = React.useRef(draft);
      draftRef.current = draft;
      const ruleHeading = React.useId();
      const locale = document.documentElement.lang || 'en';

      function accept(next, key) {
        unconfirmedSave.current = null;
        setSnapshot(next);
        setDraft(toDraft(next.config));
        setValidate(false);
        setStatus(key);
        setActivityStatus(next.activityPending ? (next.activityError ? 'error' : 'checking') : 'complete');
        if (!next.activityPending) retryRequested.current = false;
        setActivityPollKey((value) => value + 1);
      }

      async function load() {
        if (inFlight.current) return;
        pollInFlight.current?.abort();
        const controller = new AbortController();
        inFlight.current = controller;
        setBusy(true);
        setStatus('loading');
        try {
          const next = await readSnapshot(controller.signal);
          if (!controller.signal.aborted) accept(next, 'ready');
        } catch {
          if (!controller.signal.aborted) setStatus('loadFailed');
        } finally {
          if (inFlight.current === controller) inFlight.current = null;
          if (!controller.signal.aborted) setBusy(false);
          if (snapshot?.activityPending) setActivityPollKey((value) => value + 1);
        }
      }

      React.useEffect(() => {
        void load();
        return () => {
          inFlight.current?.abort();
          inFlight.current = null;
        };
      }, []);

      React.useEffect(() => {
        if (!snapshot?.activityPending) return undefined;
        let stopped = false;
        let timer;
        let delay = activityPollKey ? 0 : 3000;
        const poll = (wait = delay) => {
          timer = setTimeout(async () => {
            if (stopped) return;
            if (inFlight.current || pollInFlight.current) {
              poll(250);
              return;
            }
            const controller = new AbortController();
            pollInFlight.current = controller;
            const retryActivity = retryRequested.current;
            retryRequested.current = false;
            let pending = true;
            try {
              const next = await readSnapshot(controller.signal, { retryActivity });
              if (!controller.signal.aborted) {
                let configToKeep = snapshot?.config ?? next.config;
                const uncertain = unconfirmedSave.current;
                if (uncertain) {
                  unconfirmedSave.current = null;
                  if (sameConfig(next.config, uncertain.config)) {
                    accept(next, 'saved');
                    configToKeep = next.config;
                  } else if (sameConfig(next.config, uncertain.baseConfig)) {
                    setStatus('saveFailed');
                  } else {
                    setStatus('conflict');
                  }
                } else if (snapshot && !sameConfig(snapshot.config, next.config)) {
                  const currentDraft = draftRef.current;
                  const dirty = currentDraft && !sameConfig(snapshot.config, normalizeDraft(currentDraft, snapshot.config));
                  if (dirty) setStatus('conflict');
                  else {
                    setDraft(toDraft(next.config));
                    setStatus('ready');
                    configToKeep = next.config;
                  }
                }
                setSnapshot((current) => current ? { ...next, config: configToKeep } : next);
                pending = next.activityPending;
                setActivityStatus(next.activityPending ? (next.activityError ? 'error' : 'checking') : 'complete');
                delay = next.activityError ? Math.min(delay ? delay * 2 : 6000, 60_000) : 3000;
              }
            } catch {
              pending = true;
              delay = Math.min(delay ? delay * 2 : 6000, 60_000);
              if (!controller.signal.aborted) setActivityStatus('error');
            } finally {
              if (pollInFlight.current === controller) pollInFlight.current = null;
              if (!stopped && !controller.signal.aborted && pending) poll(delay);
            }
          }, wait);
        };
        poll(delay);
        return () => {
          stopped = true;
          clearTimeout(timer);
          pollInFlight.current?.abort();
        };
      }, [snapshot?.activityPending, activityPollKey]);

      React.useEffect(() => {
        if (['retrying', 'complete'].includes(activityStatus) && focusStatusAfterRetry.current) {
          focusStatusAfterRetry.current = false;
          activityStatusNode.current?.focus();
        }
      }, [activityStatus]);

      async function save(payload) {
        if (inFlight.current) return;
        pollInFlight.current?.abort();
        setPending(null);
        const controller = new AbortController();
        inFlight.current = controller;
        setBusy(true);
        setStatus('saving');
        let saved;
        try {
          saved = await readSnapshot(controller.signal, { payload });
        } catch (error) {
          if (controller.signal.aborted) return;
          if (error.code === 'deletion-unavailable') {
            setSnapshot((current) => ({ ...current, deleteAvailable: false }));
            setStatus('deletionSaveUnavailable');
          } else if (error.code === 'conflict' || error.status === 409) {
            setStatus('conflict');
          } else if (error.code === 'confirmation-required') {
            setStatus('confirmationRequired');
          } else if (error.code === 'invalid-settings') {
            setStatus('invalidSettings');
          } else if (error.status >= 400 && error.status < 500) {
            setStatus('saveFailed');
          } else {
            // A lost reply may follow a committed update. Read back before retrying.
            setStatus('checking');
            try {
              const next = await readSnapshot(controller.signal);
              if (!controller.signal.aborted) {
                if (sameConfig(next.config, payload.config)) saved = next;
                else setStatus(sameConfig(next.config, payload.baseConfig) ? 'saveFailed' : 'conflict');
                unconfirmedSave.current = null;
              }
            } catch {
              if (!controller.signal.aborted) {
                unconfirmedSave.current = payload;
                setStatus('unconfirmed');
              }
            }
          }
        } finally {
          if (inFlight.current === controller) inFlight.current = null;
          if (!controller.signal.aborted) {
            if (saved) accept(saved, 'saved');
            else if (snapshot?.activityPending) setActivityPollKey((value) => value + 1);
            setBusy(false);
          }
        }
      }

      const reload = ['conflict', 'unconfirmed', 'loadFailed'].includes(status);
      function update(key, value) {
        setDraft((current) => ({ ...current, [key]: value }));
        if (!reload) setStatus('');
      }

      function submit(event) {
        event.preventDefault();
        if (busy || reload || pending) return;
        const config = normalizeDraft(draft, snapshot.config);
        setValidate(true);
        const invalid = ['archive', 'delete'].some((rule) => config[rule + 'On'] && !validDays(config[rule + 'Days']));
        if (invalid || sameConfig(config, snapshot.config)) return;
        if (config.deleteOn && !snapshot.deleteAvailable && (!snapshot.config.deleteOn || config.deleteDays !== snapshot.config.deleteDays)) {
          setStatus('deletionSaveUnavailable');
          return;
        }
        const confirm = requiresConfirmation(snapshot.config, config) || (config.deleteOn && status === 'confirmationRequired');
        const payload = { config, baseConfig: snapshot.config, confirmed: confirm };
        if (confirm) setPending(payload);
        else void save(payload);
      }

      const changed = snapshot && draft && !sameConfig(snapshot.config, normalizeDraft(draft, snapshot.config));
      const errorStatus = ['saveFailed', 'conflict', 'unconfirmed', 'loadFailed', 'deletionSaveUnavailable', 'confirmationRequired', 'invalidSettings'].includes(status);
      const statusText = status === '' || status === 'ready' ? (changed ? 'dirty' : 'ready') : status;
      const activityText = {
        checking: 'activityPending', error: 'activityError', retrying: 'activityRetrying', complete: 'activityComplete',
      }[activityStatus];
      const total = snapshot && (snapshot.sessionCount === 0 || snapshot.unmeasured < snapshot.sessionCount) ? byteParts(snapshot.totalBytes, locale) : null;
      const statusRow = (showSave) => h('div', { className: 'sweep-actions' },
        h('p', { className: `sweep-small${errorStatus ? ' sweep-error' : ''}`, role: 'status' }, t(statusText)),
        reload ? h('button', { type: 'button', className: 'sweep-button', disabled: busy, onClick: load }, t('retry')) :
          showSave && h('button', { type: 'submit', className: 'sweep-button sweep-primary', disabled: busy || !changed }, t('save')));

      return h('div', { className: 'dsweeper', 'aria-busy': busy },
        h('style', null, css),
        snapshot && draft ? h(React.Fragment, null,
          h('section', { className: 'sweep-section sweep-storage' },
            h('div', null,
              h('h2', null, t('storage')),
              h('p', { className: 'sweep-small' }, t('storageHelp')),
              h('p', {
                className: `sweep-small${activityStatus === 'error' ? ' sweep-error' : ''}`,
                ref: activityStatusNode, tabIndex: -1,
                role: activityStatus === 'error' ? 'alert' : 'status',
                'aria-live': activityStatus === 'error' ? 'assertive' : 'polite',
              }, t(activityText)),
              snapshot.activityPending && ['error', 'retrying'].includes(activityStatus) && h('div', { className: 'sweep-actions' },
                h('button', { type: 'button', className: 'sweep-button', disabled: activityStatus === 'retrying', onClick: () => {
                  retryRequested.current = true;
                  focusStatusAfterRetry.current = true;
                  setActivityStatus('retrying');
                  setActivityPollKey((value) => value + 1);
                } }, t(activityStatus === 'retrying' ? 'activityRetrying' : 'retryActivity'))),
              snapshot.unmeasured > 0 && h('p', { className: 'sweep-small' }, t('unmeasured', { count: Intl.NumberFormat(locale).format(snapshot.unmeasured) }))),
            h('p', { className: 'sweep-total sweep-num' }, total ? [total[0], ' ', h('span', { key: 'unit' }, total[1])] : '—')),
          h(Activity, { days: snapshot.days, t, locale }),
          h('section', { className: 'sweep-section', 'aria-labelledby': ruleHeading },
            h('h2', { id: ruleHeading }, t('rules')),
            h('p', { className: 'sweep-rule-help sweep-small' }, t('timing')),
            snapshot.error && h('p', { className: 'sweep-rule-help sweep-small sweep-error' }, t('statsIncomplete')),
            h('form', { noValidate: true, onSubmit: submit },
              h('fieldset', { className: 'sweep-fields', disabled: busy || reload, 'aria-labelledby': ruleHeading },
                h(Rule, { rule: 'archive', t, locale, draft, update, validate }),
                h(Rule, { rule: 'delete', t, locale, draft, update, validate, unavailable: !snapshot.deleteAvailable })),
              statusRow(true))),
          h(DeleteDialog, { pending, t, onClose: () => setPending(null), onConfirm: save })) : statusRow(false));
    }

    function installDeletion(ctx) {
      let open;
      const register = (name, view, order) => ctx.slots.inject(name, () => ctx.slots.register({
        name, id: 'sweeper-delete', order, locale: namespace,
      }, view));
      const icon = h('svg', { width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
        strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
      h('path', { d: 'M10 11v6m4-6v6m5-11v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2' }));

      register('conversation.session.header.actions', ({ t, sessionId }) =>
        h('button', { type: 'button', className: 'dsweep-remove', title: t('remove'), 'aria-label': t('remove'),
          onClick: () => open?.({ sessionId }) }, icon), 30);
      const menus = ctx.get?.('contextMenus');
      if (menus) {
        const t = ctx.locale.bind(namespace);
        // DSH places Archive at 600, after the component rows, with a leading divider.
        ctx.effect(() => menus.register({
          id: 'sweeper.delete', target: 'session', order: 601, observe: () => [ctx.locale],
          resolve: ({ sessionId, displayTitle }) => [{
            id: 'delete', label: t('remove'), icon: { key: 'workspace.delete' },
            afterContent: true, danger: true, run: () => open?.({ sessionId, displayTitle }),
          }],
        }));
      } else register('sidebar.workspaces.session.menu.item', ({ t, sessionId, displayTitle, useMenuOpenState }) => {
        const [, setOpen] = useMenuOpenState();
        return h('button', { type: 'button', role: 'menuitem', className: 'dsweep-remove', onClick() {
          setOpen(false);
          open?.({ sessionId, displayTitle });
        } }, icon, t('remove'));
      }, 400);

      function Confirm({ target, close, useSessions, t }) {
        const { sessionId } = target;
        const summary = useSessions(s => s.byId?.[sessionId]);
        const dialog = React.useRef(null);
        const sending = React.useRef(false);
        const [status, setStatus] = React.useState('');
        const busy = status === 'removing';
        const id = React.useId();
        React.useEffect(() => {
          if (status && !busy) dialog.current.querySelector('button').focus();
        }, [status]);
        React.useEffect(() => {
          const node = dialog.current;
          node.showModal();
          node.querySelector('button').focus();
          return () => node.close();
        }, []);
        async function confirm() {
          if (sending.current) return;
          sending.current = true;
          setStatus('removing');
          try {
            const response = await fetch('./api/dsh-sweeper/delete', {
              method: 'POST', credentials: 'same-origin', redirect: 'error', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ sessionId, confirmed: true }), signal: AbortSignal.timeout(60000),
            });
            const result = await response.json();
            if (response.ok && result.sessionId === sessionId && result.count > 0) return close();
            setStatus(['occupied', 'protectedSession', 'missing', 'unsupported', 'childSession'].includes(result.error) ? result.error : 'deleteFailed');
          } catch { setStatus('deleteFailed'); }
          finally { sending.current = false; }
        }
        return h('div', { className: 'dsweeper' }, h('style', null, css),
          h('dialog', { ref: dialog, 'aria-labelledby': id, 'aria-describedby': `${id}-target ${id}-scope`,
            style: { overflowWrap: 'anywhere' }, onCancel(e) { e.preventDefault(); if (!sending.current) close(); } },
          h('h2', { id }, t('removeTitle')),
          h('p', { id: `${id}-target` }, h('strong', null, summary?.title || target.displayTitle || summary?.displayTitle || t('untitled')),
            h('br'), h('span', { className: 'sweep-small' }, sessionId)),
          h('p', { id: `${id}-scope` }, t('scope')),
          busy && h('progress', { 'aria-label': t('removing'), style: { width: '100%' } }),
          status && !busy && h('p', { role: 'alert', className: 'sweep-error' }, t(status)),
          h('div', { className: 'sweep-dialog-actions' },
            h('button', { type: 'button', className: 'sweep-button', disabled: busy, onClick: close }, t('cancel')),
            h('button', { type: 'button', className: 'sweep-button sweep-danger', disabled: busy || !!status && status !== 'occupied',
              onClick: confirm }, t(busy ? 'removing' : summary?.running ? 'stopRemove' : 'confirmRemove')))));
      }

      register('shell.overlay', ({ t, useSessions }) => {
        const [target, setTarget] = React.useState(null);
        React.useEffect(() => {
          open = next => setTarget(current => current ?? next);
          return () => { open = undefined; };
        }, []);
        return h(React.Fragment, null, h('style', null, `
          .dsweep-remove { display:inline-flex; align-items:center; justify-content:center; width:28px; height:28px; flex:none; border:0; padding:0; border-radius:6px; background:transparent; color:var(--dsw-alias-label-secondary); cursor:pointer; }
          .dsweep-remove[role=menuitem] { display:flex; box-sizing:border-box; width:100%; height:auto; padding:7px 8px; gap:6px; justify-content:start; font:inherit; font-size:13px; line-height:20px; color:var(--dsw-alias-state-error-primary); }
          .dsweep-remove[role=menuitem] svg { flex:none; width:14px; height:14px; }
          .dsweep-remove:is(:hover,:focus-visible) { background:var(--dsw-alias-interactive-bg-hover); color:var(--dsw-alias-state-error-primary); }
          .dsweep-remove:focus-visible { outline:2px solid var(--dsw-alias-state-business-primary); outline-offset:-2px; }
        `), target && h(Confirm, { t, useSessions, target, close: () => setTarget(null) }));
      }, 100);
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(namespace, messages));
        installDeletion(ctx);
        ctx.slots.inject(configSlot, () => ctx.slots.register({
          name: configSlot, key: '@kaczev/dsh-sweeper', locale: namespace,
        }, ({ t, view }) => view === 'page' ? h(Settings, { t }) : null));
      },
    };
  },
});
