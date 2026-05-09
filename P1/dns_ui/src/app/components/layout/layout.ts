import { Component, ChangeDetectionStrategy, inject, signal } from '@angular/core';
import { RouterOutlet, RouterLink, RouterLinkActive, Router } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { ModalComponent } from '../modal/modal';

@Component({
  selector: 'app-layout',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, ModalComponent],
  template: `
    <nav class="bg-gray-800" aria-label="Main navigation">
      <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div class="flex items-center justify-between h-16">
          <span class="text-white text-xl font-bold">DNS Manager</span>
          <div class="hidden md:flex items-center space-x-4">
            <a routerLink="/records" routerLinkActive="bg-gray-900 text-white"
               class="text-gray-300 hover:bg-gray-700 hover:text-white px-3 py-2 rounded-md text-sm font-medium">Records</a>
            <a routerLink="/ip2location" routerLinkActive="bg-gray-900 text-white"
               class="text-gray-300 hover:bg-gray-700 hover:text-white px-3 py-2 rounded-md text-sm font-medium">IP2Location</a>
            <a routerLink="/http-checks" routerLinkActive="bg-gray-900 text-white"
               class="text-gray-300 hover:bg-gray-700 hover:text-white px-3 py-2 rounded-md text-sm font-medium">HTTP Checks</a>
            <a routerLink="/tcp-checks" routerLinkActive="bg-gray-900 text-white"
               class="text-gray-300 hover:bg-gray-700 hover:text-white px-3 py-2 rounded-md text-sm font-medium">TCP Checks</a>
            <button (click)="onLogout()"
                    class="text-gray-300 hover:bg-gray-700 hover:text-white px-3 py-2 rounded-md text-sm font-medium">Logout</button>
          </div>
          <button (click)="menuOpen.update(v => !v)" type="button"
                  class="md:hidden text-gray-400 hover:text-white focus:outline-none focus:ring-2 focus:ring-white rounded-md p-2"
                  [attr.aria-expanded]="menuOpen()" aria-controls="mobile-menu" aria-label="Toggle navigation menu">
            <svg class="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke-width="1.5" stroke="currentColor" aria-hidden="true">
              <path stroke-linecap="round" stroke-linejoin="round" d="M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25h16.5" />
            </svg>
          </button>
        </div>
      </div>
      @if (menuOpen()) {
        <div class="md:hidden" id="mobile-menu">
          <div class="space-y-1 px-2 pb-3 pt-2">
            <a routerLink="/records" routerLinkActive="bg-gray-900 text-white" (click)="menuOpen.set(false)"
               class="text-gray-300 hover:bg-gray-700 hover:text-white block px-3 py-2 rounded-md text-base font-medium">Records</a>
            <a routerLink="/ip2location" routerLinkActive="bg-gray-900 text-white" (click)="menuOpen.set(false)"
               class="text-gray-300 hover:bg-gray-700 hover:text-white block px-3 py-2 rounded-md text-base font-medium">IP2Location</a>
            <a routerLink="/http-checks" routerLinkActive="bg-gray-900 text-white" (click)="menuOpen.set(false)"
               class="text-gray-300 hover:bg-gray-700 hover:text-white block px-3 py-2 rounded-md text-base font-medium">HTTP Checks</a>
            <a routerLink="/tcp-checks" routerLinkActive="bg-gray-900 text-white" (click)="menuOpen.set(false)"
               class="text-gray-300 hover:bg-gray-700 hover:text-white block px-3 py-2 rounded-md text-base font-medium">TCP Checks</a>
            <button (click)="onLogout()"
                    class="text-gray-300 hover:bg-gray-700 hover:text-white block w-full text-left px-3 py-2 rounded-md text-base font-medium">Logout</button>
          </div>
        </div>
      }
    </nav>
    <main class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
      <router-outlet />
    </main>
    <app-modal />
  `,
})
export class LayoutComponent {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  protected readonly menuOpen = signal(false);

  onLogout(): void {
    this.auth.logout();
    this.router.navigate(['/login']);
  }
}
