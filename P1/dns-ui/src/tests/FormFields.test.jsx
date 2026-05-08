import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Field, Input, Select, Btn } from '../components/FormFields';

describe('Field', () => {
  it('muestra el label y el children', () => {
    render(<Field label="Dominio"><input /></Field>);
    expect(screen.getByText('Dominio')).toBeInTheDocument();
  });

  it('muestra el hint cuando se provee', () => {
    render(<Field label="IP" hint="ej: 10.0.0.1"><input /></Field>);
    expect(screen.getByText('ej: 10.0.0.1')).toBeInTheDocument();
  });

  it('no renderiza el hint cuando no se provee', () => {
    render(<Field label="IP"><input /></Field>);
    expect(screen.queryByRole('paragraph')).not.toBeInTheDocument();
  });
});

describe('Btn', () => {
  it('ejecuta onClick al hacer clic', async () => {
    const handler = vi.fn();
    render(<Btn onClick={handler}>Guardar</Btn>);
    await userEvent.click(screen.getByText('Guardar'));
    expect(handler).toHaveBeenCalledOnce();
  });

  it('queda deshabilitado cuando disabled=true', () => {
    render(<Btn disabled>Guardar</Btn>);
    expect(screen.getByText('Guardar')).toBeDisabled();
  });

  it('no ejecuta onClick cuando está deshabilitado', async () => {
    const handler = vi.fn();
    render(<Btn onClick={handler} disabled>Guardar</Btn>);
    await userEvent.click(screen.getByText('Guardar'));
    expect(handler).not.toHaveBeenCalled();
  });
});

describe('Select', () => {
  it('llama a onChange al seleccionar una opción', async () => {
    const handler = vi.fn();
    render(
      <Select onChange={handler}>
        <option value="a">A</option>
        <option value="b">B</option>
      </Select>
    );
    await userEvent.selectOptions(screen.getByRole('combobox'), 'b');
    expect(handler).toHaveBeenCalled();
  });
});
