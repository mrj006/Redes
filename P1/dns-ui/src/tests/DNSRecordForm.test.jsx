import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import DNSRecordForm from '../forms/DNSRecordForm';

const noop = () => {};

describe('DNSRecordForm — modo creación', () => {
  it('muestra el campo Dominio solo en modo creación', () => {
    render(<DNSRecordForm onSave={noop} onCancel={noop} saving={false} />);
    expect(screen.getByPlaceholderText('mi-servicio.local')).toBeInTheDocument();
  });

  it('oculta el campo Dominio en modo edición', () => {
    const initial = { domain: 'test.local', type: 'single', ip: '1.2.3.4' };
    render(<DNSRecordForm initial={initial} onSave={noop} onCancel={noop} saving={false} />);
    expect(screen.queryByPlaceholderText('mi-servicio.local')).not.toBeInTheDocument();
  });
});

describe('DNSRecordForm — cambio de tipo', () => {
  it('al seleccionar "multi" muestra el editor de lista de IPs', async () => {
    render(<DNSRecordForm onSave={noop} onCancel={noop} saving={false} />);
    // índice 0 = Tipo de Registro, índice 1 = Tipo de Health Check
    const [typeSelect] = screen.getAllByRole('combobox');
    await userEvent.selectOptions(typeSelect, 'multi');
    expect(screen.getByPlaceholderText('10.0.0.1')).toBeInTheDocument();
    expect(screen.getByText('Agregar IP')).toBeInTheDocument();
  });

  it('al seleccionar "geo" muestra el editor de países', async () => {
    render(<DNSRecordForm onSave={noop} onCancel={noop} saving={false} />);
    const [typeSelect] = screen.getAllByRole('combobox');
    await userEvent.selectOptions(typeSelect, 'geo');
    expect(screen.getByText('Agregar País')).toBeInTheDocument();
  });

  it('al seleccionar "weight" muestra columnas IP y Peso', async () => {
    render(<DNSRecordForm onSave={noop} onCancel={noop} saving={false} />);
    const [typeSelect] = screen.getAllByRole('combobox');
    await userEvent.selectOptions(typeSelect, 'weight');
    expect(screen.getByText('IP')).toBeInTheDocument();
    expect(screen.getByText('Peso')).toBeInTheDocument();
  });
});

describe('DNSRecordForm — health check', () => {
  it('al cambiar health check a TCP desaparece el campo Path HTTP', async () => {
    render(<DNSRecordForm onSave={noop} onCancel={noop} saving={false} />);
    // el segundo combobox es el selector de Tipo de Health Check
    const [, hcSelect] = screen.getAllByRole('combobox');
    await userEvent.selectOptions(hcSelect, 'tcp');
    expect(screen.queryByPlaceholderText('/health')).not.toBeInTheDocument();
  });

  it('con health check HTTP aparecen los campos Path y Códigos', () => {
    render(<DNSRecordForm onSave={noop} onCancel={noop} saving={false} />);
    expect(screen.getByPlaceholderText('/health')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('200, 204')).toBeInTheDocument();
  });
});

describe('DNSRecordForm — onSave', () => {
  it('llama a onSave con el payload correcto para tipo single', async () => {
    const onSave = vi.fn();
    render(<DNSRecordForm onSave={onSave} onCancel={noop} saving={false} />);

    await userEvent.type(screen.getByPlaceholderText('mi-servicio.local'), 'srv.local');
    await userEvent.type(screen.getByPlaceholderText('10.0.0.1'), '9.9.9.9');
    await userEvent.click(screen.getByText('Guardar'));

    expect(onSave).toHaveBeenCalledOnce();
    const payload = onSave.mock.calls[0][0];
    expect(payload.domain).toBe('srv.local');
    expect(payload.type).toBe('single');
    expect(payload.ip).toBe('9.9.9.9');
    expect(payload.health_check).toBeDefined();
  });

  it('el botón Guardar queda deshabilitado cuando saving=true', () => {
    render(<DNSRecordForm onSave={noop} onCancel={noop} saving={true} />);
    expect(screen.getByRole('button', { name: /guardando/i })).toBeDisabled();
  });
});
