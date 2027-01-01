/* Manage Studio — V1 CMS (manual-terbantu)
 * Semua data disimpan lokal di perangkat (localStorage). Tidak ada server.
 */
(function () {
  'use strict';

  const STORAGE_KEY = 'manage-studio:items:v1';
  const YT_STUDIO_URL = 'https://studio.youtube.com';
  const THUMB_W = 480;
  const THUMB_H = 270;
  const VIEWS = ['dashboard', 'konten', 'jadwal', 'pengaturan'];

  // V2 auto-upload (aktif hanya bila config.js diisi & audit lolos)
  const CONFIG = Object.assign({
    googleClientId: '',
    googleApiEnabled: false,
    allowedChannelIds: [],
    apiBase: 'https://www.googleapis.com/youtube/v3',
    uploadBase: 'https://www.googleapis.com/upload/youtube/v3',
  }, (typeof window !== 'undefined' && window.MANAGE_STUDIO_CONFIG) || {});
  const GOOGLE_SCOPES = [
    'https://www.googleapis.com/auth/youtube.upload',
    'https://www.googleapis.com/auth/youtube.readonly',
  ].join(' ');
  const TOKEN_KEY = 'manage-studio:google-token:v1';
  const CHANNEL_KEY = 'manage-studio:channel:v1';

  const STATUS_LABEL = {
    draft: 'Draf',
    ready: 'Siap diunggah',
    uploaded: 'Terunggah',
  };

  /** @type {Array<object>} */
  let items = [];
  let currentView = 'dashboard';
  let pendingThumb = null; // dataURL thumbnail untuk form yang sedang diisi
  let editingId = null;
  let uploadTargetId = null;

  // V2 state
  let channelInfo = null;
  let gisPromise = null;
  let autoUploadItemId = null;
  let autoUploading = false;

  // ---------- Elements ----------
  const $ = (id) => document.getElementById(id);
  const appMain = document.querySelector('.app-main');
  const form = $('item-form');
  const titleInput = $('title');
  const descInput = $('description');
  const tagsInput = $('tags');
  const visibilityInput = $('visibility');
  const scheduledInput = $('scheduled');
  const thumbInput = $('thumbnail');
  const thumbStatus = $('thumb-status');
  const submitBtn = $('submit-btn');
  const itemModal = $('item-modal');
  const uploadModal = $('upload-modal');
  const uploadUrlInput = $('upload-url');
  const toastEl = $('toast');
  const searchInput = $('search-input');
  const statusFilter = $('status-filter');
  const sortSelect = $('sort-select');
  const importInput = $('import-input');

  // V2 elements
  const autoUploadModal = $('auto-upload-modal');
  const videoFileInput = $('video-file');
  const videoFileStatus = $('video-file-status');
  const autoUploadSummary = $('auto-upload-summary');
  const uploadProgressWrap = $('upload-progress-wrap');
  const uploadProgressFill = $('upload-progress-fill');
  const uploadProgressText = $('upload-progress-text');
  const autoUploadStartBtn = $('auto-upload-start-btn');
  const autoUploadCancelBtn = $('auto-upload-cancel-btn');
  const ytConnectBtn = $('yt-connect-btn');
  const ytDisconnectBtn = $('yt-disconnect-btn');
  const ytConnectStatus = $('yt-connect-status');
  const ytChannelName = $('yt-channel-name');

  // ---------- Storage ----------
  function loadItems() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (err) {
      console.warn('Gagal memuat data:', err);
      return [];
    }
  }

  function saveItems() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
      return true;
    } catch (err) {
      console.warn('Gagal menyimpan data:', err);
      showToast('Penyimpanan lokal penuh — coba hapus thumbnail atau konten lama.');
      return false;
    }
  }

  // ---------- Helpers ----------
  function uid() {
    return 'itm_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
  }

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, (ch) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    }[ch]));
  }

  function safeUrl(url) {
    return /^https?:\/\//i.test(String(url || '').trim()) ? String(url).trim() : '';
  }

  function formatDateTime(value) {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return String(value);
    try {
      return new Intl.DateTimeFormat('id-ID', {
        day: 'numeric', month: 'short', year: 'numeric',
        hour: '2-digit', minute: '2-digit',
      }).format(date);
    } catch (err) {
      return String(value);
    }
  }

  let toastTimer = null;
  function showToast(message) {
    toastEl.textContent = message;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2600);
  }

  function statusOf(item) {
    return STATUS_LABEL[item.status] ? item.status : 'draft';
  }

  // ---------- Counters ----------
  function updateCounters() {
    const set = (counterId, input, max) => {
      const len = input.value.length;
      const el = $(counterId);
      el.textContent = len + ' / ' + max;
      el.classList.toggle('over', len > max);
    };
    set('title-counter', titleInput, 100);
    set('description-counter', descInput, 5000);
    set('tags-counter', tagsInput, 500);
  }

  // ---------- Thumbnail ----------
  function processThumbnail(file) {
    return new Promise((resolve, reject) => {
      const objectUrl = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(objectUrl);
        try {
          const canvas = document.createElement('canvas');
          canvas.width = THUMB_W;
          canvas.height = THUMB_H;
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#171a21';
          ctx.fillRect(0, 0, THUMB_W, THUMB_H);
          const scale = Math.max(THUMB_W / img.width, THUMB_H / img.height);
          const srcW = THUMB_W / scale;
          const srcH = THUMB_H / scale;
          const srcX = (img.width - srcW) / 2;
          const srcY = (img.height - srcH) / 2;
          ctx.drawImage(img, srcX, srcY, srcW, srcH, 0, 0, THUMB_W, THUMB_H);
          resolve(canvas.toDataURL('image/jpeg', 0.82));
        } catch (err) {
          reject(err);
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        reject(new Error('Gambar tidak dapat dibaca'));
      };
      img.src = objectUrl;
    });
  }

  function setThumbStatus(hasThumb) {
    thumbStatus.textContent = hasThumb ? 'Thumbnail siap (pratinjau 16:9)' : 'Belum ada thumbnail';
  }

  // ---------- Navigation ----------
  function setView(view, updateHash) {
    currentView = VIEWS.includes(view) ? view : 'dashboard';
    VIEWS.forEach((v) => {
      $('view-' + v).hidden = v !== currentView;
    });
    document.querySelectorAll('.side-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-view') === currentView);
    });
    if (updateHash && location.hash.slice(1) !== currentView) {
      history.replaceState(null, '', '#' + currentView);
    }
    render();
    updateYouTubeUi();
  }

  // ---------- Render: helpers ----------
  function badgeHtml(status) {
    const s = STATUS_LABEL[status] ? status : 'draft';
    return '<span class="badge ' + s + '">' + esc(STATUS_LABEL[s]) + '</span>';
  }

  function thumbHtml(item, altFallback) {
    if (item.thumbnail) {
      return '<img src="' + esc(item.thumbnail) + '" alt="Thumbnail ' + esc(item.title || altFallback) + '" />';
    }
    return 'Tanpa thumbnail';
  }

  function emptyHtml(title, body, withAddButton) {
    return (
      '<div class="empty"><strong>' + esc(title) + '</strong>' +
      '<span>' + esc(body) + '</span>' +
      (withAddButton ? '<div style="margin-top:14px"><button class="btn btn-primary btn-sm" type="button" data-action="add">+ Tambah konten</button></div>' : '') +
      '</div>'
    );
  }

  function readyButtonsHtml(item) {
    const id = esc(item.id);
    if (CONFIG.googleApiEnabled) {
      return (
        '<button class="btn btn-sm btn-primary" type="button" data-action="autoupload" data-id="' + id + '">Unggah otomatis</button>' +
        '<button class="btn btn-sm" type="button" data-action="upload" data-id="' + id + '">Sudah diunggah</button>'
      );
    }
    return '<button class="btn btn-sm btn-primary" type="button" data-action="upload" data-id="' + id + '">Sudah diunggah</button>';
  }

  function contentRow(item, withActions) {
    const status = statusOf(item);
    const safeLink = safeUrl(item.videoUrl);
    const scheduleText = formatDateTime(item.scheduled);
    const uploadedText = formatDateTime(item.uploadedAt);

    const chips = [];
    chips.push(badgeHtml(status));
    if (scheduleText) chips.push('<span>🗓 ' + esc(scheduleText) + '</span>');
    if (item.visibility) chips.push('<span>👁 ' + esc(item.visibility) + '</span>');
    if (item.tags) chips.push('<span>#' + esc(item.tags) + '</span>');

    let actionsHtml = '';
    if (withActions) {
      const actions = [];
      actions.push('<button class="btn btn-sm" type="button" data-action="copy" data-id="' + esc(item.id) + '">Salin</button>');
      if (status === 'draft') {
        actions.push('<button class="btn btn-sm" type="button" data-action="ready" data-id="' + esc(item.id) + '">Tandai siap</button>');
      }
      if (status === 'ready') {
        actions.push(readyButtonsHtml(item));
      }
      if (status === 'uploaded' && safeLink) {
        actions.push('<a class="btn btn-sm" href="' + esc(safeLink) + '" target="_blank" rel="noopener">Buka video ↗</a>');
      }
      actions.push('<button class="btn btn-sm btn-ghost" type="button" data-action="edit" data-id="' + esc(item.id) + '">Edit</button>');
      actions.push('<button class="btn btn-sm btn-ghost btn-danger" type="button" data-action="delete" data-id="' + esc(item.id) + '">Hapus</button>');
      actionsHtml = '<div class="content-actions">' + actions.join('') + '</div>';
    }

    return (
      '<article class="content-row" data-item-id="' + esc(item.id) + '">' +
        '<div class="thumb">' + thumbHtml(item, 'konten') + '</div>' +
        '<div class="content-info">' +
          '<div class="item-title">' + esc(item.title) + '</div>' +
          '<div class="item-meta">' + chips.join('') + '</div>' +
          (item.description ? '<p class="item-desc">' + esc(item.description) + '</p>' : '') +
          (status === 'uploaded' && uploadedText ? '<div class="item-meta" style="margin-top:6px"><span>Diunggah ' + esc(uploadedText) + '</span></div>' : '') +
        '</div>' +
        actionsHtml +
      '</article>'
    );
  }

  // ---------- Render: sections ----------
  function render() {
    renderStats();
    renderDashboard();
    renderContent();
    renderSchedule();
  }

  function renderStats() {
    $('stat-total').textContent = items.length;
    $('stat-draft').textContent = items.filter((it) => statusOf(it) === 'draft').length;
    $('stat-ready').textContent = items.filter((it) => statusOf(it) === 'ready').length;
    $('stat-uploaded').textContent = items.filter((it) => statusOf(it) === 'uploaded').length;
  }

  function renderDashboard() {
    const el = $('dash-recent');
    if (items.length === 0) {
      el.innerHTML = emptyHtml(
        'Belum ada konten',
        'Mulai dengan menambahkan konten pertama Anda ke antrean.',
        true
      );
      return;
    }
    const latest = items
      .slice()
      .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
      .slice(0, 5);
    el.innerHTML = latest.map((it) => contentRow(it, false)).join('');
  }

  function applyContentFilters() {
    const query = (searchInput.value || '').trim().toLowerCase();
    const status = statusFilter.value || 'all';
    const sort = sortSelect.value || 'newest';

    let list = items.slice();

    if (status !== 'all') {
      list = list.filter((it) => statusOf(it) === status);
    }

    if (query) {
      list = list.filter((it) => {
        const haystack = [it.title, it.description, it.tags].join(' ').toLowerCase();
        return haystack.includes(query);
      });
    }

    if (sort === 'title') {
      list.sort((a, b) => String(a.title || '').localeCompare(String(b.title || ''), 'id'));
    } else if (sort === 'schedule') {
      list.sort((a, b) => {
        const da = a.scheduled ? new Date(a.scheduled).getTime() : NaN;
        const db = b.scheduled ? new Date(b.scheduled).getTime() : NaN;
        if (Number.isNaN(da) && Number.isNaN(db)) return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
        if (Number.isNaN(da)) return 1;
        if (Number.isNaN(db)) return -1;
        return da - db;
      });
    } else {
      list.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    }

    return list;
  }

  function renderContent() {
    const el = $('content-list');
    const list = applyContentFilters();

    if (items.length === 0) {
      $('content-count').textContent = '0 konten';
      el.innerHTML = emptyHtml(
        'Belum ada konten',
        'Tambahkan konten pertama Anda untuk mulai mengelola antrean.',
        true
      );
      return;
    }

    $('content-count').textContent = list.length + ' dari ' + items.length + ' konten';

    if (list.length === 0) {
      el.innerHTML = emptyHtml('Tidak ada konten yang cocok', 'Ubah kata kunci pencarian atau filter status.');
      return;
    }

    el.innerHTML = list.map((it) => contentRow(it, true)).join('');
  }

  function renderSchedule() {
    const el = $('schedule-list');

    if (items.length === 0) {
      el.innerHTML = emptyHtml('Belum ada jadwal', 'Tambahkan konten dan tetapkan tanggal unggah untuk melihatnya di sini.', true);
      return;
    }

    const scheduled = items
      .filter((it) => it.scheduled && !Number.isNaN(new Date(it.scheduled).getTime()))
      .sort((a, b) => new Date(a.scheduled).getTime() - new Date(b.scheduled).getTime());

    const unscheduled = items
      .filter((it) => !it.scheduled || Number.isNaN(new Date(it.scheduled).getTime()))
      .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));

    const parts = [];

    if (scheduled.length > 0) {
      parts.push('<h3 class="schedule-group-title">Terjadwal (' + scheduled.length + ')</h3>');
      parts.push(
        '<div class="schedule-list">' +
        scheduled.map((it) => {
          const when = new Date(it.scheduled).getTime();
          const overdue = when < Date.now() && statusOf(it) !== 'uploaded';
          return (
            '<div class="schedule-row">' +
              '<div class="schedule-date' + (overdue ? ' overdue' : '') + '">' +
                esc(formatDateTime(it.scheduled)) +
                (overdue ? '<div class="schedule-note">Waktu sudah lewat</div>' : '') +
              '</div>' +
              '<div class="schedule-main">' +
                '<div class="item-title">' + esc(it.title) + '</div>' +
                '<div class="item-meta">' + badgeHtml(statusOf(it)) + (it.tags ? '<span>#' + esc(it.tags) + '</span>' : '') + '</div>' +
              '</div>' +
              '<div class="content-actions">' +
                '<button class="btn btn-sm" type="button" data-action="edit" data-id="' + esc(it.id) + '">Edit</button>' +
                (statusOf(it) === 'ready' ? readyButtonsHtml(it) : '') +
              '</div>' +
            '</div>'
          );
        }).join('') +
        '</div>'
      );
    }

    if (unscheduled.length > 0) {
      parts.push('<h3 class="schedule-group-title">Belum dijadwalkan (' + unscheduled.length + ')</h3>');
      parts.push(
        '<div class="schedule-list">' +
        unscheduled.map((it) =>
          '<div class="schedule-row">' +
            '<div class="schedule-date muted">—</div>' +
            '<div class="schedule-main">' +
              '<div class="item-title">' + esc(it.title) + '</div>' +
              '<div class="item-meta">' + badgeHtml(statusOf(it)) + '</div>' +
            '</div>' +
            '<div class="content-actions">' +
              '<button class="btn btn-sm" type="button" data-action="edit" data-id="' + esc(it.id) + '">Edit</button>' +
              (statusOf(it) === 'ready' ? readyButtonsHtml(it) : '') +
            '</div>' +
          '</div>'
        ).join('') +
        '</div>'
      );
    }

    if (parts.length === 0) {
      el.innerHTML = emptyHtml('Belum ada jadwal', 'Tambahkan konten dan tetapkan tanggal unggah untuk melihatnya di sini.', true);
      return;
    }

    el.innerHTML = parts.join('');
  }

  // ---------- Item modal (tambah/edit) ----------
  function openItemModal(item) {
    const isEdit = !!item;
    editingId = isEdit ? item.id : null;

    $('item-modal-title').textContent = isEdit ? 'Edit konten' : 'Tambah konten';
    $('item-modal-desc').textContent = isEdit
      ? 'Perbarui metadata, thumbnail, atau jadwal konten ini.'
      : 'Isi metadata, pilih thumbnail, dan atur jadwal.';

    titleInput.value = isEdit ? (item.title || '') : '';
    descInput.value = isEdit ? (item.description || '') : '';
    tagsInput.value = isEdit ? (item.tags || '') : '';
    visibilityInput.value = isEdit ? (item.visibility || 'private') : 'private';
    scheduledInput.value = isEdit ? (item.scheduled || '') : '';
    thumbInput.value = '';
    pendingThumb = isEdit ? (item.thumbnail || null) : null;
    setThumbStatus(!!pendingThumb);

    submitBtn.textContent = isEdit ? 'Simpan perubahan' : 'Tambah ke antrean';
    updateCounters();

    itemModal.classList.add('open');
    titleInput.focus();
  }

  function closeItemModal() {
    itemModal.classList.remove('open');
    editingId = null;
    pendingThumb = null;
    form.reset();
    setThumbStatus(false);
    updateCounters();
  }

  function handleSubmit(event) {
    event.preventDefault();
    const title = titleInput.value.trim();
    if (!title) {
      showToast('Judul wajib diisi.');
      titleInput.focus();
      return;
    }
    if (title.length > 100) {
      showToast('Judul maksimal 100 karakter.');
      return;
    }
    if (descInput.value.length > 5000) {
      showToast('Deskripsi maksimal 5000 karakter.');
      return;
    }
    if (tagsInput.value.length > 500) {
      showToast('Tag maksimal 500 karakter.');
      return;
    }

    const now = new Date().toISOString();

    if (editingId) {
      const existing = items.find((it) => it.id === editingId);
      if (!existing) {
        showToast('Konten tidak ditemukan.');
        closeItemModal();
        render();
        return;
      }
      existing.title = title;
      existing.description = descInput.value.trim();
      existing.tags = tagsInput.value.trim();
      existing.visibility = visibilityInput.value;
      existing.scheduled = scheduledInput.value || '';
      existing.thumbnail = pendingThumb || '';
      existing.updatedAt = now;
      if (saveItems()) showToast('Perubahan disimpan.');
    } else {
      items.push({
        id: uid(),
        title,
        description: descInput.value.trim(),
        tags: tagsInput.value.trim(),
        visibility: visibilityInput.value,
        scheduled: scheduledInput.value || '',
        thumbnail: pendingThumb || '',
        status: 'draft',
        videoUrl: '',
        createdAt: now,
        updatedAt: now,
        uploadedAt: '',
      });
      if (saveItems()) showToast('Konten ditambahkan ke antrean.');
    }

    closeItemModal();
    render();
  }

  function handleThumbChange() {
    const file = thumbInput.files && thumbInput.files[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      showToast('Pilih berkas gambar untuk thumbnail.');
      thumbInput.value = '';
      return;
    }
    processThumbnail(file)
      .then((dataUrl) => {
        pendingThumb = dataUrl;
        setThumbStatus(true);
        showToast('Thumbnail siap disimpan.');
      })
      .catch(() => {
        thumbInput.value = '';
        showToast('Gagal memproses thumbnail.');
      });
  }

  // ---------- Item actions ----------
  function copyMetadata(item) {
    const lines = [];
    lines.push('Judul: ' + (item.title || ''));
    lines.push('');
    lines.push('Deskripsi:');
    lines.push(item.description || '-');
    lines.push('');
    lines.push('Tag: ' + (item.tags || '-'));
    lines.push('Visibilitas: ' + (item.visibility || 'private'));
    if (item.scheduled) lines.push('Jadwal: ' + formatDateTime(item.scheduled));
    return copyText(lines.join('\n'));
  }

  async function copyText(text) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (err) {
      // lanjut ke fallback
    }
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (err) {
      return false;
    }
  }

  function openUploadModal(id) {
    const item = items.find((it) => it.id === id);
    if (!item) return;
    uploadTargetId = id;
    uploadUrlInput.value = item.videoUrl || '';
    $('upload-modal-desc').textContent =
      'Tempel tautan video YouTube (opsional) untuk "' + item.title + '".';
    uploadModal.classList.add('open');
    uploadUrlInput.focus();
  }

  function closeUploadModal() {
    uploadModal.classList.remove('open');
    uploadTargetId = null;
  }

  function confirmUpload() {
    if (!uploadTargetId) return;
    const item = items.find((it) => it.id === uploadTargetId);
    if (!item) {
      closeUploadModal();
      return;
    }
    const url = uploadUrlInput.value.trim();
    if (url && !safeUrl(url)) {
      showToast('Tautan harus diawali http:// atau https://');
      return;
    }
    item.status = 'uploaded';
    item.videoUrl = url;
    item.uploadedAt = new Date().toISOString();
    item.updatedAt = item.uploadedAt;
    if (saveItems()) {
      showToast('Ditandai sudah diunggah.');
      closeUploadModal();
      render();
    }
  }

  function handleActionClick(event) {
    const gotoBtn = event.target.closest('[data-goto]');
    if (gotoBtn) {
      setView(gotoBtn.getAttribute('data-goto'), true);
      return;
    }

    const target = event.target.closest('[data-action]');
    if (!target) return;
    const action = target.getAttribute('data-action');

    if (action === 'add') {
      openItemModal(null);
      return;
    }

    const id = target.getAttribute('data-id');
    const item = items.find((it) => it.id === id);
    if (!item) return;

    switch (action) {
      case 'copy':
        copyMetadata(item).then((ok) =>
          showToast(ok ? 'Metadata disalin ke clipboard.' : 'Gagal menyalin — salin manual dari form Edit.')
        );
        break;
      case 'ready':
        item.status = 'ready';
        item.updatedAt = new Date().toISOString();
        if (saveItems()) {
          showToast('Ditandai siap diunggah.');
          render();
        }
        break;
      case 'upload':
        openUploadModal(id);
        break;
      case 'autoupload':
        openAutoUploadModal(item);
        break;
      case 'edit':
        openItemModal(item);
        break;
      case 'delete':
        if (window.confirm('Hapus "' + item.title + '" dari daftar konten?')) {
          items = items.filter((it) => it.id !== id);
          if (editingId === id) closeItemModal();
          if (saveItems()) {
            showToast('Konten dihapus.');
            render();
          }
        }
        break;
      default:
        break;
    }
  }

  // ---------- Pengaturan ----------
  function exportItems() {
    if (items.length === 0) {
      showToast('Belum ada data untuk diekspor.');
      return;
    }
    const payload = {
      app: 'manage-studio',
      version: 1,
      exportedAt: new Date().toISOString(),
      items,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'manage-studio-backup-' + new Date().toISOString().slice(0, 10) + '.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast('Cadangan JSON diunduh.');
  }

  function handleImportFile() {
    const file = importInput.files && importInput.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        const list = Array.isArray(parsed) ? parsed : (parsed && Array.isArray(parsed.items) ? parsed.items : null);
        if (!list) throw new Error('Format berkas tidak dikenali.');

        const now = new Date().toISOString();
        const existingIds = new Set(items.map((it) => it.id));
        let added = 0;
        let invalid = 0;

        list.forEach((raw) => {
          if (!raw || typeof raw.title !== 'string' || !raw.title.trim()) {
            invalid += 1;
            return;
          }
          let id = typeof raw.id === 'string' && raw.id ? raw.id : uid();
          if (existingIds.has(id)) id = uid();
          existingIds.add(id);

          items.push({
            id,
            title: raw.title.trim().slice(0, 100),
            description: typeof raw.description === 'string' ? raw.description.slice(0, 5000) : '',
            tags: typeof raw.tags === 'string' ? raw.tags.slice(0, 500) : '',
            visibility: ['private', 'unlisted', 'public'].includes(raw.visibility) ? raw.visibility : 'private',
            scheduled: typeof raw.scheduled === 'string' ? raw.scheduled : '',
            thumbnail: typeof raw.thumbnail === 'string' && raw.thumbnail.startsWith('data:image/') ? raw.thumbnail : '',
            status: ['draft', 'ready', 'uploaded'].includes(raw.status) ? raw.status : 'draft',
            videoUrl: typeof raw.videoUrl === 'string' ? raw.videoUrl : '',
            createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : now,
            updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : now,
            uploadedAt: typeof raw.uploadedAt === 'string' ? raw.uploadedAt : '',
          });
          added += 1;
        });

        if (added === 0) {
          showToast('Tidak ada konten valid yang bisa diimpor.');
        } else if (saveItems()) {
          showToast('Impor selesai: ' + added + ' konten ditambahkan' + (invalid ? ' (' + invalid + ' dilewati)' : '') + '.');
          render();
        }
      } catch (err) {
        showToast('Gagal mengimpor: berkas JSON tidak valid.');
      }
      importInput.value = '';
    };
    reader.onerror = () => {
      showToast('Gagal membaca berkas.');
      importInput.value = '';
    };
    reader.readAsText(file);
  }

  function clearAll() {
    if (items.length === 0) {
      showToast('Belum ada data untuk dihapus.');
      return;
    }
    if (!window.confirm('Hapus SEMUA konten dari Manage Studio? Tindakan ini tidak dapat dibatalkan.')) return;
    items = [];
    if (saveItems()) {
      closeItemModal();
      showToast('Semua data konten dihapus.');
      render();
    }
  }

  // ---------- V2: OAuth Google & auto-upload YouTube ----------
  function isGoogleConfigured() {
    return !!(CONFIG.googleApiEnabled && CONFIG.googleClientId);
  }

  function getToken() {
    try {
      const raw = sessionStorage.getItem(TOKEN_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.access_token) return null;
      if (!parsed.expires_at || Date.now() >= parsed.expires_at - 30000) {
        sessionStorage.removeItem(TOKEN_KEY);
        return null;
      }
      return parsed;
    } catch (err) {
      return null;
    }
  }

  function saveToken(accessToken, expiresInSeconds) {
    const ttl = Number(expiresInSeconds) > 0 ? Number(expiresInSeconds) : 3599;
    const payload = {
      access_token: accessToken,
      expires_at: Date.now() + ttl * 1000,
    };
    try {
      sessionStorage.setItem(TOKEN_KEY, JSON.stringify(payload));
    } catch (err) {
      console.warn('Gagal menyimpan token sesi:', err);
    }
  }

  function clearToken() {
    try {
      sessionStorage.removeItem(TOKEN_KEY);
      sessionStorage.removeItem(CHANNEL_KEY);
    } catch (err) {
      // abaikan
    }
    channelInfo = null;
  }

  function loadChannelInfo() {
    try {
      const raw = sessionStorage.getItem(CHANNEL_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (err) {
      return null;
    }
  }

  function updateYouTubeUi() {
    const phaseTag = $('yt-phase-tag');
    const hint = $('yt-connect-hint');
    if (!isGoogleConfigured()) {
      if (phaseTag) phaseTag.textContent = 'V2 · setelah audit';
      if (hint) hint.textContent = 'Setelah audit Google API lolos dan config.js diisi, hubungkan akun YouTube untuk mengunggah otomatis. Di V1 Anda tetap mengunggah manual lewat tombol YouTube Studio.';
      ytConnectStatus.textContent = 'Belum dikonfigurasi. Isi googleClientId dan aktifkan googleApiEnabled di config.js setelah audit Google lolos.';
      ytChannelName.textContent = '';
      ytConnectBtn.disabled = true;
      ytConnectBtn.hidden = false;
      ytDisconnectBtn.hidden = true;
      return;
    }
    if (phaseTag) phaseTag.textContent = 'V2 · pengujian';
    if (hint) hint.textContent = 'V2 aktif dalam mode pengujian (sebelum audit). Hubungkan akun YouTube untuk mengunggah otomatis. Anda tetap bisa mengunggah manual lewat tombol YouTube Studio.';
    ytConnectBtn.disabled = false;
    const token = getToken();
    if (token) {
      ytConnectStatus.textContent = 'Terhubung ke YouTube.';
      ytChannelName.textContent = channelInfo && channelInfo.title ? 'Channel: ' + channelInfo.title : '';
      ytConnectBtn.hidden = true;
      ytDisconnectBtn.hidden = false;
    } else {
      ytConnectStatus.textContent = 'Belum terhubung.';
      ytChannelName.textContent = '';
      ytConnectBtn.hidden = false;
      ytDisconnectBtn.hidden = true;
    }
  }

  function loadGisScript() {
    if (window.google && window.google.accounts && window.google.accounts.oauth2) {
      return Promise.resolve();
    }
    if (gisPromise) return gisPromise;
    gisPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.defer = true;
      script.onload = () => resolve();
      script.onerror = () => {
        gisPromise = null;
        reject(new Error('Gagal memuat Google Identity Services. Periksa koneksi internet.'));
      };
      document.head.appendChild(script);
    });
    return gisPromise;
  }

  async function connectYouTube() {
    if (!isGoogleConfigured()) {
      showToast('Auto-upload V2 belum dikonfigurasi (lihat config.js).');
      return;
    }
    try {
      await loadGisScript();
    } catch (err) {
      showToast(err.message);
      return;
    }
    try {
      const tokenClient = window.google.accounts.oauth2.initTokenClient({
        client_id: CONFIG.googleClientId,
        scope: GOOGLE_SCOPES,
        callback: async (response) => {
          if (response.error) {
            showToast('Izin ditolak: ' + response.error);
            return;
          }
          saveToken(response.access_token, response.expires_in);
          const connected = await refreshChannel();
          updateYouTubeUi();
          if (connected) showToast('Akun YouTube terhubung.');
        },
      });
      tokenClient.requestAccessToken({ prompt: '' });
    } catch (err) {
      showToast('Gagal memulai otorisasi Google: ' + (err.message || err));
    }
  }

  function disconnectYouTube() {
    const token = getToken();
    const finish = () => {
      clearToken();
      updateYouTubeUi();
      showToast('Koneksi YouTube diputus.');
    };
    if (token && window.google && window.google.accounts && window.google.accounts.oauth2 && window.google.accounts.oauth2.revoke) {
      window.google.accounts.oauth2.revoke(token.access_token, finish);
    } else {
      finish();
    }
  }

  function isChannelAllowed(channelId) {
    const allowed = Array.isArray(CONFIG.allowedChannelIds)
      ? CONFIG.allowedChannelIds.map((v) => String(v || '').trim()).filter(Boolean)
      : [];
    return allowed.length === 0 || allowed.includes(String(channelId || ''));
  }

  async function refreshChannel() {
    const token = getToken();
    if (!token) return false;
    try {
      const res = await fetch(CONFIG.apiBase + '/channels?part=snippet&mine=true', {
        headers: { Authorization: 'Bearer ' + token.access_token },
      });
      if (res.status === 401) {
        clearToken();
        return false;
      }
      if (!res.ok) return false;
      const data = await res.json();
      const first = data.items && data.items[0];
      const id = first && first.id;
      const title = first && first.snippet && first.snippet.title;
      if (!id) {
        channelInfo = null;
        return false;
      }
      if (!isChannelAllowed(id)) {
        clearToken();
        channelInfo = null;
        showToast('Akun YouTube ini tidak diizinkan. Aplikasi hanya mendukung channel yang terdaftar.');
        try {
          if (window.google && window.google.accounts && window.google.accounts.oauth2 && window.google.accounts.oauth2.revoke) {
            window.google.accounts.oauth2.revoke(token.access_token, () => {});
          }
        } catch (err) {
          // abaikan kegagalan revoke
        }
        return false;
      }
      channelInfo = { id, title: title || '' };
      try {
        sessionStorage.setItem(CHANNEL_KEY, JSON.stringify(channelInfo));
      } catch (err) {
        // abaikan
      }
      return true;
    } catch (err) {
      // kegagalan jaringan tidak mengganggu alur utama
      return false;
    }
  }

  async function readApiError(res) {
    let message = 'Permintaan ditolak (HTTP ' + res.status + ')';
    try {
      const data = await res.json();
      if (data && data.error && data.error.message) {
        message = data.error.message + ' (HTTP ' + res.status + ')';
      }
    } catch (err) {
      // abaikan body non-JSON
    }
    const error = new Error(message);
    error.status = res.status;
    return error;
  }

  function buildVideoMetadata(item) {
    const snippet = {
      title: item.title,
      description: item.description || '',
      categoryId: '22',
    };
    const tags = String(item.tags || '')
      .split(',')
      .map((tag) => tag.trim())
      .filter(Boolean);
    if (tags.length > 0) snippet.tags = tags;

    const status = {
      privacyStatus: ['private', 'unlisted', 'public'].includes(item.visibility) ? item.visibility : 'private',
    };
    if (item.scheduled) {
      const when = new Date(item.scheduled);
      if (!Number.isNaN(when.getTime()) && when.getTime() > Date.now()) {
        status.privacyStatus = 'private';
        status.publishAt = when.toISOString();
      }
    }
    return { snippet, status };
  }

  function dataUrlToBlob(dataUrl) {
    const parts = String(dataUrl).split(',');
    const header = parts[0] || '';
    const body = parts[1] || '';
    const mimeMatch = header.match(/data:(.*?);/);
    const mime = mimeMatch ? mimeMatch[1] : 'image/jpeg';
    const binary = atob(body);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return new Blob([bytes], { type: mime });
  }

  async function createResumableSession(token, file, metadata) {
    const res = await fetch(CONFIG.uploadBase + '/videos?uploadType=resumable&part=snippet,status', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + token,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': file.type || 'video/*',
        'X-Upload-Content-Length': String(file.size),
      },
      body: JSON.stringify(metadata),
    });
    if (!res.ok) throw await readApiError(res);
    const uploadUrl = res.headers.get('Location') || res.headers.get('location');
    if (!uploadUrl) throw new Error('Server tidak mengembalikan URL unggah.');
    return uploadUrl;
  }

  function uploadFileWithProgress(uploadUrl, file) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('PUT', uploadUrl, true);
      xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && event.total > 0) {
          showUploadProgress(event.loaded / event.total);
        }
      };
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          try {
            resolve(JSON.parse(xhr.responseText || '{}'));
          } catch (err) {
            reject(new Error('Respons unggahan tidak dapat dibaca.'));
          }
        } else {
          let message = 'Unggahan ditolak (HTTP ' + xhr.status + ')';
          try {
            const parsed = JSON.parse(xhr.responseText || '{}');
            if (parsed && parsed.error && parsed.error.message) {
              message = parsed.error.message + ' (HTTP ' + xhr.status + ')';
            }
          } catch (err) {
            // abaikan
          }
          const error = new Error(message);
          error.status = xhr.status;
          reject(error);
        }
      };
      xhr.onerror = () => reject(new Error('Kesalahan jaringan saat mengunggah video.'));
      xhr.onabort = () => reject(new Error('Unggahan dibatalkan.'));
      xhr.send(file);
    });
  }

  async function uploadThumbnailToYouTube(token, videoId, dataUrl) {
    const blob = dataUrlToBlob(dataUrl);
    const res = await fetch(
      CONFIG.uploadBase + '/thumbnails/set?videoId=' + encodeURIComponent(videoId) + '&uploadType=media',
      {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + token,
          'Content-Type': blob.type,
        },
        body: blob,
      }
    );
    if (!res.ok) throw await readApiError(res);
  }

  function showUploadProgress(fraction) {
    const pct = Math.max(0, Math.min(100, Math.round(fraction * 100)));
    uploadProgressWrap.hidden = false;
    uploadProgressFill.style.width = pct + '%';
    uploadProgressText.textContent = pct + '%';
  }

  function setAutoUploadBusy(busy) {
    autoUploadStartBtn.disabled = busy;
    autoUploadCancelBtn.disabled = busy;
    videoFileInput.disabled = busy;
    autoUploadStartBtn.textContent = busy ? 'Mengunggah…' : 'Mulai unggah';
  }

  function resetAutoUploadModal() {
    videoFileInput.value = '';
    videoFileStatus.textContent = 'Belum ada berkas dipilih';
    uploadProgressWrap.hidden = true;
    uploadProgressFill.style.width = '0%';
    uploadProgressText.textContent = '0%';
    setAutoUploadBusy(false);
  }

  function openAutoUploadModal(item) {
    if (!isGoogleConfigured()) {
      showToast('Auto-upload V2 belum dikonfigurasi (lihat config.js).');
      return;
    }
    if (!getToken()) {
      showToast('Hubungkan akun YouTube terlebih dahulu di menu Pengaturan.');
      setView('pengaturan', true);
      return;
    }
    autoUploadItemId = item.id;
    resetAutoUploadModal();

    const scheduleText = formatDateTime(item.scheduled);
    const summaryParts = [];
    summaryParts.push('<div><strong>' + esc(item.title) + '</strong></div>');
    summaryParts.push(
      '<div class="item-meta">' +
        badgeHtml(statusOf(item)) +
        '<span>👁 ' + esc(item.visibility || 'private') + '</span>' +
        (scheduleText ? '<span>🗓 ' + esc(scheduleText) + '</span>' : '') +
        (item.thumbnail ? '<span>🖼 Thumbnail akan diunggah</span>' : '') +
      '</div>'
    );
    if (item.scheduled) {
      const when = new Date(item.scheduled);
      if (!Number.isNaN(when.getTime()) && when.getTime() <= Date.now()) {
        summaryParts.push(
          '<div class="auto-summary-note">Jadwal sudah lewat — video akan diunggah dengan visibilitas ' +
          esc(item.visibility || 'private') + ' tanpa penjadwalan publishAt.</div>'
        );
      } else if (!Number.isNaN(when.getTime())) {
        summaryParts.push(
          '<div class="auto-summary-note">Video akan diunggah sebagai private dan dijadwalkan tayang pada ' +
          esc(scheduleText) + ' (publishAt).</div>'
        );
      }
    }
    autoUploadSummary.innerHTML = summaryParts.join('');
    autoUploadModal.classList.add('open');
    videoFileInput.focus();
  }

  function closeAutoUploadModal() {
    if (autoUploading) return;
    autoUploadModal.classList.remove('open');
    autoUploadItemId = null;
    resetAutoUploadModal();
  }

  async function startAutoUpload() {
    if (autoUploading) return;
    const item = items.find((it) => it.id === autoUploadItemId);
    if (!item) return;

    const file = videoFileInput.files && videoFileInput.files[0];
    if (!file) {
      showToast('Pilih berkas video terlebih dahulu.');
      videoFileInput.focus();
      return;
    }
    const token = getToken();
    if (!token) {
      showToast('Sesi Google berakhir — hubungkan ulang akun YouTube di Pengaturan.');
      closeAutoUploadModalForce();
      setView('pengaturan', true);
      updateYouTubeUi();
      return;
    }

    autoUploading = true;
    setAutoUploadBusy(true);
    showUploadProgress(0);

    try {
      const metadata = buildVideoMetadata(item);
      const uploadUrl = await createResumableSession(token.access_token, file, metadata);
      const video = await uploadFileWithProgress(uploadUrl, file);
      const videoId = video && video.id;
      if (!videoId) throw new Error('YouTube tidak mengembalikan ID video.');

      let thumbNote = '';
      if (item.thumbnail) {
        try {
          await uploadThumbnailToYouTube(token.access_token, videoId, item.thumbnail);
        } catch (err) {
          if (err && err.status === 401) {
            clearToken();
            updateYouTubeUi();
          }
          thumbNote = ' (thumbnail gagal diunggah: ' + (err.message || 'kesalahan tidak diketahui') + ')';
        }
      }

      item.status = 'uploaded';
      item.videoUrl = 'https://youtu.be/' + videoId;
      item.uploadedAt = new Date().toISOString();
      item.updatedAt = item.uploadedAt;
      if (saveItems()) {
        showToast('Video berhasil diunggah ke YouTube.' + thumbNote);
        autoUploading = false;
        closeAutoUploadModalForce();
        render();
      }
    } catch (err) {
      if (err && err.status === 401) {
        clearToken();
        updateYouTubeUi();
        showToast('Sesi Google berakhir — hubungkan ulang akun YouTube di Pengaturan.');
      } else {
        showToast('Gagal mengunggah: ' + (err.message || err));
      }
      uploadProgressText.textContent = 'Gagal';
    } finally {
      autoUploading = false;
      setAutoUploadBusy(false);
    }
  }

  function closeAutoUploadModalForce() {
    autoUploadModal.classList.remove('open');
    autoUploadItemId = null;
    resetAutoUploadModal();
  }

  // ---------- Events ----------
  function bindEvents() {
    // Sidebar navigation
    document.querySelectorAll('.side-btn').forEach((btn) => {
      btn.addEventListener('click', () => setView(btn.getAttribute('data-view'), true));
    });
    window.addEventListener('hashchange', () => {
      setView(location.hash.slice(1) || 'dashboard', false);
    });

    // Actions (tambah, edit, hapus, salin, ubah status, goto)
    appMain.addEventListener('click', handleActionClick);

    // Form modal
    form.addEventListener('submit', handleSubmit);
    $('cancel-edit-btn').addEventListener('click', closeItemModal);
    itemModal.addEventListener('click', (event) => {
      if (event.target === itemModal) closeItemModal();
    });
    [titleInput, descInput, tagsInput].forEach((input) => {
      input.addEventListener('input', updateCounters);
    });
    thumbInput.addEventListener('change', handleThumbChange);

    // Filters
    searchInput.addEventListener('input', renderContent);
    statusFilter.addEventListener('change', renderContent);
    sortSelect.addEventListener('change', renderContent);

    // Upload modal
    $('upload-confirm-btn').addEventListener('click', confirmUpload);
    $('upload-cancel-btn').addEventListener('click', closeUploadModal);
    uploadModal.addEventListener('click', (event) => {
      if (event.target === uploadModal) closeUploadModal();
    });
    uploadUrlInput.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        confirmUpload();
      }
    });

    // V2: koneksi YouTube & auto-upload
    ytConnectBtn.addEventListener('click', connectYouTube);
    ytDisconnectBtn.addEventListener('click', disconnectYouTube);
    $('auto-upload-start-btn').addEventListener('click', startAutoUpload);
    autoUploadCancelBtn.addEventListener('click', closeAutoUploadModal);
    autoUploadModal.addEventListener('click', (event) => {
      if (event.target === autoUploadModal) closeAutoUploadModal();
    });
    videoFileInput.addEventListener('change', () => {
      const file = videoFileInput.files && videoFileInput.files[0];
      if (!file) {
        videoFileStatus.textContent = 'Belum ada berkas dipilih';
        return;
      }
      const mb = (file.size / (1024 * 1024)).toFixed(1);
      videoFileStatus.textContent = file.name + ' · ' + mb + ' MB';
    });

    // Keyboard: Escape closes modals
    document.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      if (itemModal.classList.contains('open')) closeItemModal();
      else if (uploadModal.classList.contains('open')) closeUploadModal();
      else if (autoUploadModal.classList.contains('open')) closeAutoUploadModal();
    });

    // Pengaturan
    $('open-yt-btn').addEventListener('click', () => {
      window.open(YT_STUDIO_URL, '_blank', 'noopener');
    });
    $('export-btn').addEventListener('click', exportItems);
    $('import-btn').addEventListener('click', () => importInput.click());
    importInput.addEventListener('change', handleImportFile);
    $('clear-btn').addEventListener('click', clearAll);
  }

  // ---------- Init ----------
  items = loadItems();
  channelInfo = loadChannelInfo();
  bindEvents();
  updateCounters();
  updateYouTubeUi();
  if (isGoogleConfigured() && getToken()) {
    refreshChannel().then(updateYouTubeUi);
  }
  setView(location.hash.slice(1) || 'dashboard', false);
})();
