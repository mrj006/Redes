import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { CookieService } from 'ngx-cookie-service';
import { Observable, map, catchError, of } from 'rxjs';
import { environment } from '../../environments/environment';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly cookieService = inject(CookieService);

  readonly isAuthenticated = signal(false);

  login(username: string, password: string): Observable<boolean> {
    const url = `${environment.DNS_API_HOST}${environment.DNS_API_AUTH}`;
    return this.http.get(url, { params: { username, password }, responseType: 'text' }).pipe(
      map((token) => {
        this.cookieService.set('username', username);
        this.cookieService.set('auth_token', token);
        this.isAuthenticated.set(true);
        return true;
      }),
      catchError((error) => {
        this.isAuthenticated.set(false);
        return of(false);
      }),
    );
  }

  logout(): void {
    this.isAuthenticated.set(false);
  }
}
