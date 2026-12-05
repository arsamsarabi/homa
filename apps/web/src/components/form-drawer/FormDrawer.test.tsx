import { afterEach, describe, expect, mock, test } from 'bun:test';
import { MantineProvider, TextInput } from '@mantine/core';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import '@/lib/i18n';
import { FormDrawer, FormFooter } from './FormDrawer';

afterEach(cleanup);

describe('FormDrawer', () => {
  test('a form with its footer: the error shows above the buttons and Save submits', () => {
    const onSave = mock(() => {});
    const onCancel = mock(() => {});
    render(
      <MantineProvider>
        <FormDrawer opened onClose={onCancel} title="Edit thing">
          <form
            onSubmit={(e): void => {
              e.preventDefault();
              onSave();
            }}
          >
            <TextInput label="Name" />
            <FormFooter submitLabel="Save thing" onCancel={onCancel} error="Couldn't save: nope" />
          </form>
        </FormDrawer>
      </MantineProvider>,
    );
    expect(screen.getByRole('dialog', { name: 'Edit thing' })).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toContain("Couldn't save: nope");
    fireEvent.click(screen.getByRole('button', { name: 'Save thing' }));
    expect(onSave).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  test('while its data loads it shows placeholders, not the form', () => {
    render(
      <MantineProvider>
        <FormDrawer opened onClose={(): void => {}} title="Edit thing" loading>
          <TextInput label="Name" />
        </FormDrawer>
      </MantineProvider>,
    );
    expect(screen.queryByRole('textbox', { name: 'Name' })).toBeNull();
    expect(screen.getByLabelText('Loading')).toBeTruthy();
  });
});
