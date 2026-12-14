import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection, signal } from '@angular/core';
import { Analytics } from '@angular/fire/analytics';

import { Home } from './home';
import { HistoryPrompt } from '../../models/prompt.model';
import { AiService } from '../../services/core/ai/ai.service';
import { AuthService } from '../../services/core/auth/auth.service';
import { UserDataService } from '../../services/core/user-data/user-data.service';
import { UserPromptService } from '../../services/user-prompt/user-prompt.service';
import { LoadingMessagesService } from '../../services/loading-messages/loading-messages.service';
import { SeoService } from '../../services/core/seo/seo.service';
import { ThemeService } from '../../services/theme/theme.service';

describe('Home', () => {
  let component: Home;
  let fixture: ComponentFixture<Home>;
  let aiError: ReturnType<typeof signal<string | null>>;
  let isAuthed: ReturnType<typeof signal<boolean>>;
  let aiServiceMock: {
    error: ReturnType<typeof signal<string | null>>;
    resultImageURL: ReturnType<typeof signal<string | null>>;
    generateContent: jasmine.Spy;
  };
  let userDataServiceMock: {
    generations: ReturnType<typeof signal<number>>;
    canGenerateImage: jasmine.Spy;
    incrementImageGenerations: jasmine.Spy;
  };
  let userPromptServiceMock: {
    prompts: ReturnType<typeof signal<HistoryPrompt[]>>;
    loading: ReturnType<typeof signal<boolean>>;
    error: ReturnType<typeof signal<string | null>>;
    addPrompt: jasmine.Spy;
    clearAllForCurrentUser: jasmine.Spy;
  };
  let loadingMessagesMock: {
    currentMessage: ReturnType<typeof signal<string>>;
    startCycling: jasmine.Spy;
    stopCycling: jasmine.Spy;
  };

  function mockMatchMedia(options: { isDesktop: boolean; reducedMotion?: boolean }): void {
    spyOn(window, 'matchMedia').and.callFake((query: string) => {
      let matches = false;
      if (query.includes('min-width: 64rem')) {
        matches = options.isDesktop;
      } else if (query.includes('prefers-reduced-motion')) {
        matches = Boolean(options.reducedMotion);
      }
      return {
        matches,
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      } as MediaQueryList;
    });
  }

  beforeEach(async () => {
    aiError = signal<string | null>(null);
    isAuthed = signal(false);
    aiServiceMock = {
      error: aiError,
      resultImageURL: signal<string | null>(null),
      generateContent: jasmine.createSpy('generateContent'),
    };
    userDataServiceMock = {
      generations: signal(0),
      canGenerateImage: jasmine.createSpy('canGenerateImage').and.returnValue(true),
      incrementImageGenerations: jasmine.createSpy('incrementImageGenerations'),
    };
    userPromptServiceMock = {
      prompts: signal([]),
      loading: signal(false),
      error: signal(null),
      addPrompt: jasmine.createSpy('addPrompt').and.resolveTo(),
      clearAllForCurrentUser: jasmine.createSpy('clearAllForCurrentUser').and.resolveTo(),
    };
    loadingMessagesMock = {
      currentMessage: signal('Setting up studio lights…'),
      startCycling: jasmine.createSpy('startCycling'),
      stopCycling: jasmine.createSpy('stopCycling'),
    };

    await TestBed.configureTestingModule({
      imports: [Home],
      providers: [
        provideZonelessChangeDetection(),
        { provide: AiService, useValue: aiServiceMock },
        {
          provide: AuthService,
          useValue: {
            isAuthenticated: isAuthed,
            currentUser: signal(null),
          },
        },
        { provide: UserDataService, useValue: userDataServiceMock },
        { provide: UserPromptService, useValue: userPromptServiceMock },
        { provide: LoadingMessagesService, useValue: loadingMessagesMock },
        { provide: SeoService, useValue: { setMeta: jasmine.createSpy('setMeta') } },
        { provide: ThemeService, useValue: { festiveTheme: signal(false) } },
        { provide: Analytics, useValue: {} },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(Home);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('smoothly scrolls to the result section immediately on mobile when generate is clicked', async () => {
    mockMatchMedia({ isDesktop: false, reducedMotion: false });

    const resultEl = (fixture.nativeElement as HTMLElement).querySelector(
      '.result-card'
    ) as HTMLElement;
    const scrollSpy = spyOn(resultEl, 'scrollIntoView');

    let resolveGeneration!: (value: string) => void;
    aiServiceMock.generateContent.and.returnValue(
      new Promise<string>((resolve) => {
        resolveGeneration = resolve;
      })
    );

    component.base64Images.set(['ZmFrZQ==']);
    component.prompt.set('Warm morning sunlight on marble surface');
    await fixture.whenStable();

    const generateBtn = (fixture.nativeElement as HTMLElement).querySelector(
      '.btn-generate'
    ) as HTMLButtonElement;
    expect(generateBtn.disabled).toBeFalse();

    generateBtn.click();
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    await fixture.whenStable();

    expect(scrollSpy).toHaveBeenCalledOnceWith({ behavior: 'smooth', block: 'start' });
    expect(component.loading()).toBeTrue();
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('.viewfinder--loading')
    ).not.toBeNull();

    resolveGeneration('data:image/png;base64,ZmFrZQ==');
    await Promise.resolve();
    await fixture.whenStable();

    expect(component.loading()).toBeFalse();
    expect(component.hasResult()).toBeTrue();
    expect(component.generationError()).toBeNull();
    expect(userDataServiceMock.incrementImageGenerations).toHaveBeenCalledTimes(1);
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('.viewfinder--filled img')
    ).not.toBeNull();
  });

  it('respects prefers-reduced-motion when scrolling to result on mobile', async () => {
    mockMatchMedia({ isDesktop: false, reducedMotion: true });

    const resultEl = (fixture.nativeElement as HTMLElement).querySelector(
      '.result-card'
    ) as HTMLElement;
    const scrollSpy = spyOn(resultEl, 'scrollIntoView');
    aiServiceMock.generateContent.and.resolveTo('data:image/png;base64,ZmFrZQ==');

    component.base64Images.set(['ZmFrZQ==']);
    component.prompt.set('Minimalist backdrop');
    await component.generate();
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

    expect(scrollSpy).toHaveBeenCalledOnceWith({ behavior: 'auto', block: 'start' });
  });

  it('does not scroll to the result section on desktop viewports', async () => {
    mockMatchMedia({ isDesktop: true });
    const resultEl = (fixture.nativeElement as HTMLElement).querySelector(
      '.result-card'
    ) as HTMLElement;
    const scrollSpy = spyOn(resultEl, 'scrollIntoView');
    aiServiceMock.generateContent.and.resolveTo('data:image/png;base64,ZmFrZQ==');

    component.base64Images.set(['ZmFrZQ==']);
    component.prompt.set('Studio shot');
    await component.generate();

    expect(scrollSpy).not.toHaveBeenCalled();
  });

  it('shows the error message in the result section when generation returns empty data', async () => {
    mockMatchMedia({ isDesktop: false });
    const errorMsg = 'We could not create an image from that. Try a simpler prompt or a different photo.';
    aiServiceMock.generateContent.and.callFake(async () => {
      aiError.set(errorMsg);
      return '';
    });

    component.base64Images.set(['ZmFrZQ==']);
    component.prompt.set('Studio shot');
    await component.generate();
    await fixture.whenStable();

    const host = fixture.nativeElement as HTMLElement;
    expect(component.loading()).toBeFalse();
    expect(component.hasResult()).toBeFalse();
    expect(component.generationError()).toBe(errorMsg);
    expect(userDataServiceMock.incrementImageGenerations).not.toHaveBeenCalled();
    expect(userPromptServiceMock.addPrompt).not.toHaveBeenCalled();
    expect(host.querySelector('.viewfinder--error')?.textContent).toContain(errorMsg);
    expect(host.querySelector('.status-pill--danger')?.textContent?.trim()).toBe('Error');
    expect(host.querySelector('.viewfinder--filled')).toBeNull();
  });

  it('shows the error message in the result section when generation rejects', async () => {
    mockMatchMedia({ isDesktop: false });
    aiServiceMock.generateContent.and.rejectWith(new Error('Network unavailable'));

    component.base64Images.set(['ZmFrZQ==']);
    component.prompt.set('Studio shot');
    await component.generate();
    await fixture.whenStable();

    const host = fixture.nativeElement as HTMLElement;
    expect(component.loading()).toBeFalse();
    expect(component.generationError()).toBe('Network unavailable');
    expect(host.querySelector('.viewfinder--error')?.textContent).toContain('Network unavailable');
  });

  it('scrolls back to the composer card on mobile and focuses prompt on scrollToComposer()', () => {
    mockMatchMedia({ isDesktop: false, reducedMotion: false });
    const host = fixture.nativeElement as HTMLElement;
    const composerEl = host.querySelector('.composer-card') as HTMLElement;
    const promptEl = host.querySelector('#prompt') as HTMLTextAreaElement;
    const scrollSpy = spyOn(composerEl, 'scrollIntoView');
    const focusSpy = spyOn(promptEl, 'focus');

    component.scrollToComposer();

    expect(scrollSpy).toHaveBeenCalledOnceWith({ behavior: 'smooth', block: 'start' });
    expect(focusSpy).toHaveBeenCalledOnceWith({ preventScroll: true });
  });

  it('does not trap vertical document scrolling inside cards, preview strip, or history on mobile viewports', async () => {
    // Karma's headless viewport is 800x600 (< 64rem desktop breakpoint)
    expect(window.matchMedia('(min-width: 64rem)').matches).toBeFalse();

    component.filePreviewUrls.set(['data:image/png;base64,ZmFrZQ==']);
    isAuthed.set(true);
    userPromptServiceMock.prompts.set([
      {
        id: '1',
        userId: 'u1',
        prompt: 'Warm studio lighting',
        createdAt: null,
        updatedAt: null,
        imageBase64: 'data:image/png;base64,ZmFrZQ==',
      },
    ]);
    await fixture.whenStable();

    const host = fixture.nativeElement as HTMLElement;
    const composerCard = host.querySelector('.composer-card') as HTMLElement;
    const resultCard = host.querySelector('.result-card') as HTMLElement;
    const previewList = host.querySelector('.preview-list') as HTMLElement;
    const historyList = host.querySelector('.history') as HTMLElement;

    expect(composerCard).not.toBeNull();
    expect(resultCard).not.toBeNull();
    expect(previewList).not.toBeNull();
    expect(historyList).not.toBeNull();

    const composerStyle = getComputedStyle(composerCard);
    const resultStyle = getComputedStyle(resultCard);
    const previewStyle = getComputedStyle(previewList);
    const historyStyle = getComputedStyle(historyList);

    expect(composerStyle.overflowY).toBe('visible');
    expect(composerStyle.overscrollBehaviorY).toBe('auto');
    expect(resultStyle.overflowY).toBe('visible');
    expect(resultStyle.overscrollBehaviorY).toBe('auto');
    expect(previewStyle.overscrollBehaviorY).toBe('auto');
    expect(previewStyle.overscrollBehaviorX).toBe('contain');
    expect(historyStyle.overscrollBehaviorY).toBe('auto');
  });
});
