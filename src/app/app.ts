import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Navbar } from './shared/navbar/navbar';
import { RouterOutlet } from '@angular/router';
import { FestiveDecorations } from './shared/festive-decorations/festive-decorations';
import { ThemeService } from './services/theme/theme.service';


@Component({
  selector: 'app-root',
  imports: [Navbar, RouterOutlet, FestiveDecorations],
  templateUrl: './app.html',
  styleUrl: './app.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {
  themeService = inject(ThemeService);
}
