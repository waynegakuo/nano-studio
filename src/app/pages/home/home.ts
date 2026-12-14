import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  PLATFORM_ID,
  signal,
  viewChild,
} from '@angular/core';
import { CommonModule, isPlatformBrowser, NgOptimizedImage } from '@angular/common';
import {PromptHistoryItem} from '../../models/prompt.model';
import {AiService} from '../../services/core/ai/ai.service';
import {LoadingMessagesService} from '../../services/loading-messages/loading-messages.service';
import {TruncateTextPipe} from '../../pipes/truncate-text/truncate-text-pipe';
import {UserPromptService} from '../../services/user-prompt/user-prompt.service';
import {AuthService} from '../../services/core/auth/auth.service';
import {Analytics, logEvent} from '@angular/fire/analytics';
import {UserDataService} from '../../services/core/user-data/user-data.service';
import { SeoService } from '../../services/core/seo/seo.service';
import { ThemeService } from '../../services/theme/theme.service';



@Component({
  selector: 'app-home',
  imports: [CommonModule, NgOptimizedImage, TruncateTextPipe],
  templateUrl: './home.html',
  styleUrl: './home.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Home {
  // Preset prompts (could be externalized to a service later)
  readonly presets = signal<{ id: number; title: string; description: string }[]>([
    {
      id: 1,
      title: 'Studio',
      description: 'Studio lighting, high contrast product shot, reflective surface'
    },
    {
      id: 2,
      title: 'Soft',
      description: 'Soft pastel background, minimal shadows, lifestyle vibe'
    },
    {
      id: 3,
      title: 'Noir',
      description: 'Moody noir lighting, dramatic shadows, premium feel'
    },
    {
      id: 4,
      title: 'Vibrant',
      description: 'Bright gradient backdrop, playful, vibrant retail look'
    },
  ]);

  readonly selectedPreset = signal<string | null>(null);

  // Auth state
  public authService = inject(AuthService);
  public userDataService = inject(UserDataService);
  public themeService = inject(ThemeService);

  readonly isAuthed = computed(() => this.authService.isAuthenticated());

  // User input state
  readonly prompt = signal<string>('');
  readonly files = signal<File[]>([]);
  readonly filePreviewUrls = signal<string[]>([]);

  readonly base64Images = signal<string[]>([]);

  // Generation state
  readonly loading = signal<boolean>(false);
  readonly resultUrl = signal<string | null>(null);
  readonly generationError = signal<string | null>(null);

  private readonly composerSection = viewChild<ElementRef<HTMLElement>>('composerSection');
  private readonly resultSection = viewChild<ElementRef<HTMLElement>>('resultSection');
  private readonly promptArea = viewChild<ElementRef<HTMLTextAreaElement>>('promptArea');

  platformId = inject(PLATFORM_ID);

  // History backed by UserPromptService
  readonly userPromptService = inject(UserPromptService);
  readonly history = computed<PromptHistoryItem[]>(() => {
    const items = this.userPromptService.prompts();
    return items.map(it => {
      const created = it.createdAt;
      const timestamp = created && typeof (created as { toMillis: () => number }).toMillis === 'function'
        ? (created as { toMillis: () => number }).toMillis()
        : Date.now();
      return { prompt: it.prompt, timestamp, imageBase64: it.imageBase64 };
    });
  });
  readonly activeHistoryItem = signal<PromptHistoryItem | null>(null);
  readonly viewingHistory = signal<boolean>(false);
  readonly historyImageBase64 = signal<string | null>(null);

  readonly remainingGenerations = computed(() => {
    const user = this.authService.currentUser();
    // Set quota based on user type
    const quota = (user && !user.isAnonymous) ? 10 : 5;
    // Read the reactive `generations` signal from the service
    const usedGenerations = this.userDataService.generations();
    const remaining = quota - usedGenerations;
    // Ensure the result is never negative
    return Math.max(0, remaining);
  });

  readonly canGenerate = computed(() => this.base64Images().length > 0 && this.prompt().trim().length > 0 && !this.loading() && this.userDataService.canGenerateImage(this.authService.currentUser()));
  readonly hasResult = computed(() => Boolean(this.resultUrl()));

  aiService = inject(AiService);
  loadingMessagesService = inject(LoadingMessagesService);
  fireAnalytics = inject(Analytics);
  private readonly seo = inject(SeoService);

  constructor() {
    // Set homepage SEO on initial render (SSR-safe)
    this.seo.setMeta({
      title: 'Nano Studio — AI-Powered Image Editing for SMEs',
      description: 'Create high-quality, on-brand product images using AI. Edit, enhance, and generate visuals in seconds.',
      path: '/'
    });
  }

  onSelectPreset(preset: { id: number; title: string; description: string }): void {
    // Mark the selected preset by title and prefill the prompt with its description
    this.selectedPreset.set(preset.title);
    this.activeHistoryItem.set(null);
    this.prompt.set(preset.description);
  }

  onPromptInput(value: string): void {
    this.prompt.set(value);
    // If user edits the prompt so it no longer matches the description of the selected preset, clear selection
    const selectedTitle = this.selectedPreset();
    if (selectedTitle) {
      const match = this.presets().find(p => p.title === selectedTitle);
      if (!match || match.description !== value) {
        this.selectedPreset.set(null);
      }
    }
  }

  onFileChange(fileList: FileList | null): void {
    if (!fileList || fileList.length === 0) {
      this.clearFiles();
      return;
    }

    const validFiles: File[] = [];
    for (let i = 0; i < fileList.length; i++) {
      const file = fileList.item(i)!;
      const type = file.type.toLowerCase();
      const isValid = type === 'image/jpeg' || type === 'image/png' || type === 'image/jpg';
      if (!isValid) {
        alert(`"${file.name}" is not a JPG or PNG image and was skipped.`);
        continue;
      }
      validFiles.push(file);
    }

    if (validFiles.length === 0) {
      this.clearFiles();
      return;
    }

    this.clearFiles();
    this.files.set(validFiles);

    // Create preview URLs (SSR-safe)
    if (typeof window !== 'undefined' && 'URL' in window) {
      this.filePreviewUrls.set(validFiles.map(f => URL.createObjectURL(f)));
    }

    // Read all files as base64
    const base64Results: string[] = new Array(validFiles.length).fill('');
    let loaded = 0;
    validFiles.forEach((file, index) => {
      const reader = new FileReader();
      reader.onload = () => {
        const base64 = reader.result as string;
        base64Results[index] = base64.split(',')[1];
        loaded++;
        if (loaded === validFiles.length) {
          this.base64Images.set([...base64Results]);
        }
      };
      reader.readAsDataURL(file);
    });
  }

  removeFile(index: number): void {
    const urls = this.filePreviewUrls();
    if (typeof window !== 'undefined' && urls[index]) {
      try { URL.revokeObjectURL(urls[index]); } catch { /* noop */ }
    }
    this.files.update(f => f.filter((_, i) => i !== index));
    this.filePreviewUrls.update(u => u.filter((_, i) => i !== index));
    this.base64Images.update(b => b.filter((_, i) => i !== index));
  }

  private clearFiles(): void {
    if (typeof window !== 'undefined') {
      this.filePreviewUrls().forEach(url => {
        try { URL.revokeObjectURL(url); } catch { /* noop */ }
      });
    }
    this.files.set([]);
    this.filePreviewUrls.set([]);
    this.base64Images.set([]);
  }

  async generate(): Promise<void> {
    if (!this.canGenerate()) return;
    this.loading.set(true);
    this.resultUrl.set(null);
    this.generationError.set(null);
    // Clear history view so the new result is shown
    this.viewingHistory.set(false);
    this.historyImageBase64.set(null);
    this.activeHistoryItem.set(null);

    // On mobile viewports, smoothly scroll to the result card as an immediate visual cue
    this.scrollToResultOnMobile();

    // Start cycling through loading messages every second
    this.loadingMessagesService.startCycling();

    const currentPrompt = this.prompt().trim();

    try {
      const res = await this.aiService.generateContent(this.prompt(), this.base64Images());
      // Stop message cycling
      this.loadingMessagesService.stopCycling();

      if (!res) {
        const message =
          this.aiService.error() ?? 'Failed to generate image. Please try again.';
        this.generationError.set(message);
        this.loading.set(false);
        return;
      }

      // Increment image generations count for anonymous or signed-in user
      this.userDataService.incrementImageGenerations(this.authService.currentUser());

      this.resultUrl.set(res);
      this.loading.set(false);
      try {
        logEvent(this.fireAnalytics, 'image_generated');
      } catch {
        // Non-blocking analytics failure
      }

      // Persist prompt to user history via service
      try {
        await this.userPromptService.addPrompt(currentPrompt, res);
      } catch (e) {
        console.error('Failed to save prompt history:', e);
      }
    } catch (error: unknown) {
      // Stop message cycling on error as well
      this.loadingMessagesService.stopCycling();
      const message =
        this.aiService.error() ??
        (error instanceof Error && error.message
          ? error.message
          : 'Failed to generate image. Please try again.');
      this.generationError.set(message);
      this.loading.set(false);
      console.error('Generation failed:', error);
    }
  }

  scrollToComposer(): void {
    if (!isPlatformBrowser(this.platformId)) return;

    const target = this.composerSection()?.nativeElement;
    const promptEl = this.promptArea()?.nativeElement;

    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      const isMobileStackedLayout = !window.matchMedia('(min-width: 64rem)').matches;
      if (isMobileStackedLayout && target) {
        const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        target.scrollIntoView({
          behavior: prefersReducedMotion ? 'auto' : 'smooth',
          block: 'start',
        });
      }
    }

    promptEl?.focus({ preventScroll: true });
  }

  private scrollToResultOnMobile(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;

    const isMobileStackedLayout = !window.matchMedia('(min-width: 64rem)').matches;
    if (!isMobileStackedLayout) return;

    const target = this.resultSection()?.nativeElement;
    if (!target) return;

    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const behavior: ScrollBehavior = prefersReducedMotion ? 'auto' : 'smooth';

    const scroll = () => {
      target.scrollIntoView({ behavior, block: 'start' });
    };

    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(scroll);
    } else {
      scroll();
    }
  }

  downloadResult(event: Event): void {
    const url = this.resultUrl();
    if (!url) return;

    const fileName = `nano_${Date.now().toString(36)}.png`;
    const anchor = event.currentTarget as HTMLAnchorElement | null;
    const isDataUrl = url.startsWith('data:');
    const isIOS = typeof navigator !== 'undefined' && /iP(hone|od|ad)/.test(navigator.userAgent);

    // iOS Safari/Chrome have limitations with the download attribute, especially for data URLs
    if (isIOS) {
      event.preventDefault();
      try {
        const blob = isDataUrl ? this.dataUrlToBlob(url) : null;

        // Try Web Share API with files (best UX on iOS if supported)
        const nav = navigator as Navigator & {
          share?: (data: ShareData) => Promise<void>;
          canShare?: (data?: ShareData) => boolean;
        };

        if (blob && nav.share) {
          const file = new File([blob], fileName, { type: blob.type || 'image/png' });
          const shareData: ShareData = { files: [file], title: 'Nano Studio', text: 'Generated image' };
          const canShareFiles = typeof nav.canShare === 'function' ? nav.canShare(shareData) : true;
          if (canShareFiles) {
            nav.share(shareData).catch(() => {
              // If user cancels or share fails, fallback to opening in a new tab
              const blobUrl = URL.createObjectURL(blob);
              window.open(blobUrl, '_blank');
              setTimeout(() => URL.revokeObjectURL(blobUrl), 30000);
            });
            return;
          }
        }

        // Fallback: open the image in a new tab where the user can long‑press/save
        const openUrl = blob ? URL.createObjectURL(blob) : url;
        window.open(openUrl, '_blank');
        if (blob) setTimeout(() => URL.revokeObjectURL(openUrl), 30000);
        logEvent(this.fireAnalytics, 'image_downloaded');
      } catch {
        // Last resort
        window.open(url, '_blank');
      }
      return;
    }

    // Non‑iOS: allow default anchor download behavior, but ensure blob URLs for data URLs
    if (isDataUrl && anchor) {
      try {
        const blob = this.dataUrlToBlob(url);
        const blobUrl = URL.createObjectURL(blob);
        anchor.href = blobUrl;
        anchor.download = fileName;
        // Let the native click continue; revoke after some time
        setTimeout(() => URL.revokeObjectURL(blobUrl), 30000);
        logEvent(this.fireAnalytics, 'image_downloaded');
      } catch {
        // If conversion fails, fallback to original href
        if (anchor) anchor.href = url;
      }
    }
  }

  onSelectHistoryItem(item: PromptHistoryItem): void {
    // Load the historical prompt and set it to the prompt signal
    this.prompt.set(item.prompt);
    // Set this item as the active history item
    this.activeHistoryItem.set(item);
    // Clear any previously selected preset since history item is now active
    this.selectedPreset.set(null);
    // Show the stored image if available
    this.historyImageBase64.set(item.imageBase64 ?? null);
    this.viewingHistory.set(true);
  }

  downloadHistoryImage(event: Event): void {
    const url = this.historyImageBase64();
    if (!url) return;

    const fileName = `nano_${Date.now().toString(36)}.png`;
    const anchor = event.currentTarget as HTMLAnchorElement | null;
    const isIOS = typeof navigator !== 'undefined' && /iP(hone|od|ad)/.test(navigator.userAgent);

    if (isIOS) {
      event.preventDefault();
      try {
        const blob = this.dataUrlToBlob(url);
        const nav = navigator as Navigator & {
          share?: (data: ShareData) => Promise<void>;
          canShare?: (data?: ShareData) => boolean;
        };
        if (blob && nav.share) {
          const file = new File([blob], fileName, { type: blob.type || 'image/png' });
          const shareData: ShareData = { files: [file], title: 'Nano Studio', text: 'Historical image' };
          const canShareFiles = typeof nav.canShare === 'function' ? nav.canShare(shareData) : true;
          if (canShareFiles) {
            nav.share(shareData).catch(() => {
              const blobUrl = URL.createObjectURL(blob);
              window.open(blobUrl, '_blank');
              setTimeout(() => URL.revokeObjectURL(blobUrl), 30000);
            });
            return;
          }
        }
        const openUrl = blob ? URL.createObjectURL(blob) : url;
        window.open(openUrl, '_blank');
        if (blob) setTimeout(() => URL.revokeObjectURL(openUrl), 30000);
        logEvent(this.fireAnalytics, 'history_image_downloaded');
      } catch {
        window.open(url, '_blank');
      }
      return;
    }

    if (anchor) {
      try {
        const blob = this.dataUrlToBlob(url);
        const blobUrl = URL.createObjectURL(blob);
        anchor.href = blobUrl;
        anchor.download = fileName;
        setTimeout(() => URL.revokeObjectURL(blobUrl), 30000);
        logEvent(this.fireAnalytics, 'history_image_downloaded');
      } catch {
        anchor.href = url;
      }
    }
  }

  onDismissHistoryView(): void {
    this.viewingHistory.set(false);
    this.historyImageBase64.set(null);
    this.activeHistoryItem.set(null);
  }

  async onClearHistory(): Promise<void> {
    try {
      await this.userPromptService.clearAllForCurrentUser();
      this.activeHistoryItem.set(null);
      this.viewingHistory.set(false);
      this.historyImageBase64.set(null);
    } catch (e) {
      console.error('Failed to clear history:', e);
    }
  }

  private dataUrlToBlob(dataUrl: string): Blob {
    const [meta, base64] = dataUrl.split(',');
    const mimeMatch = /data:([^;]+);base64/.exec(meta);
    const mime = mimeMatch ? mimeMatch[1] : 'application/octet-stream';
    const binary = atob(base64);
    const len = binary.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) bytes[i] = binary.charCodeAt(i);
    return new Blob([bytes], { type: mime });
  }
}
