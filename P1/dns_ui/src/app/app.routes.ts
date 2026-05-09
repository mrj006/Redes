import { Routes } from '@angular/router';
import { authGuard } from './guards/auth.guard';

export const routes: Routes = [
  {
    path: 'login',
    loadComponent: () => import('./components/login/login').then(m => m.LoginComponent),
  },
  {
    path: '',
    loadComponent: () => import('./components/layout/layout').then(m => m.LayoutComponent),
    canActivate: [authGuard],
    children: [
      { path: 'records', loadComponent: () => import('./components/records/records').then(m => m.RecordsComponent) },
      { path: 'ip2location', loadComponent: () => import('./components/ip2location/ip2location').then(m => m.Ip2locationComponent) },
      { path: 'http-checks', loadComponent: () => import('./components/http-checks/http-checks').then(m => m.HttpChecksComponent) },
      { path: 'tcp-checks', loadComponent: () => import('./components/tcp-checks/tcp-checks').then(m => m.TcpChecksComponent) },
      { path: '', redirectTo: 'records', pathMatch: 'full' },
    ],
  },
  { path: '**', redirectTo: 'login' },
];
