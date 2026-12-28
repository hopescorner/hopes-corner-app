import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import React from 'react';
import HolidayRegistrationClient from '../HolidayRegistrationClient';
import { todayPacificDateString } from '@/lib/utils/date';

vi.mock('@/lib/holiday/ticketImage', () => ({
    downloadTicketImage: vi.fn().mockResolvedValue(true),
    downloadTicketPdf: vi.fn().mockResolvedValue(true),
}));

global.fetch = vi.fn();

function switchToEnglish() {
    fireEvent.click(screen.getByRole('button', { name: 'English' }));
}

describe('HolidayRegistrationClient', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        process.env.NEXT_PUBLIC_HOLIDAY_EVENT_MONTH_DAY = '12-20';
        (global.fetch as any).mockImplementation((url: string, opts?: any) => {
            if (url.includes('/api/holiday/register') && opts?.method === 'POST') {
                const payload = JSON.parse(opts.body || '{}');
                return Promise.resolve({
                    ok: true,
                    json: async () => ({
                        registration: {
                            id: 'reg-new-1',
                            ticketNumber: 88,
                            eventYear: 2026,
                            parentName: 'Test Parent',
                            phone: '650-555-0111',
                            city: 'Mountain View',
                            housingStatus: 'house_apartment',
                            incomeRange: '0_40k',
                            timeSlot: '09:00 AM - 09:20 AM',
                            language: payload.language || 'es',
                            status: 'registered',
                            groceryCards: 1,
                            teenCards: 1,
                            qrCodeDataUrl: 'data:image/png;base64,mockqrdata',
                            children: (payload.children || []).map((child: any, index: number) => ({
                                id: `c${index + 1}`,
                                name: child.name,
                                age: child.age,
                                ageGroup: 'child',
                            })),
                            createdAt: '2026-11-01T12:00:00Z',
                            updatedAt: '2026-11-01T12:00:00Z',
                        },
                    }),
                });
            }

            return Promise.resolve({
                ok: false,
                json: async () => ({ error: 'Not found' }),
            });
        });
    });

    afterEach(() => {
        delete process.env.NEXT_PUBLIC_HOLIDAY_EVENT_MONTH_DAY;
    });

    it('renders the public registration form in Spanish by default', () => {
        render(<HolidayRegistrationClient />);

        expect(screen.getByTestId('holiday-registration-page')).toBeDefined();
        expect(screen.getByTestId('holiday-gift-icon')).toBeDefined();
        fireEvent.click(screen.getByRole('button', { name: 'Empezar registro' }));
        expect(document.activeElement).toHaveAttribute('autocomplete', 'name');
        expect(screen.getByText(/DISTRIBUCIÓN DE JUGUETES NAVIDEÑOS/i)).toBeDefined();
        expect(screen.getByText(/Cómo Funciona/i)).toBeDefined();
        expect(screen.getByText(/^Regístrese$/i)).toBeDefined();
        expect(screen.getByText(/Reciba Su Boleto/i)).toBeDefined();
        expect(screen.getByText(/Recoja Regalos/i)).toBeDefined();
        expect(screen.getByText(/Información del Padre \/ Tutor/i)).toBeDefined();
        expect(screen.getByText(/Horario de Llegada Automático/i)).toBeDefined();
        expect(screen.getByRole('button', { name: /Completar Registro y Obtener Boleto/i })).toBeDefined();
        expect(screen.queryByText(/How It Works/i)).toBeNull();
    });

    it('switches languages dynamically to English and Mandarin including instructions', () => {
        render(<HolidayRegistrationClient />);

        switchToEnglish();
        expect(screen.getByText(/HOLIDAY TOY DISTRIBUTION/i)).toBeDefined();
        expect(screen.getByText(/How It Works/i)).toBeDefined();
        expect(screen.getByText(/^Register$/i)).toBeDefined();
        expect(screen.getByText(/Parent \/ Guardian Information/i)).toBeDefined();
        expect(screen.getByText(/Automatic Arrival Window/i)).toBeDefined();

        // Switch to Mandarin
        const zhBtn = screen.getByRole('button', { name: /中文/i });
        fireEvent.click(zhBtn);
        expect(screen.getByText(/年度节日玩具分发活动/i)).toBeDefined();
        expect(screen.getByText(/活动流程/i)).toBeDefined();
        expect(screen.getByText(/^登记$/i)).toBeDefined();
        expect(screen.getByText(/家长 \/ 监护人信息/i)).toBeDefined();
        expect(screen.getByText(/自动分配到场时间段/i)).toBeDefined();
    });

    it('allows adding and removing children', () => {
        render(<HolidayRegistrationClient />);
        switchToEnglish();

        const addChildBtn = screen.getByRole('button', { name: /Add Another Child/i });
        fireEvent.click(addChildBtn);

        expect(screen.getByText(/Child #2/i)).toBeDefined();
    });

    it('stops at three children and tells families to register in person', () => {
        render(<HolidayRegistrationClient />);
        switchToEnglish();

        const addChildBtn = screen.getByRole('button', { name: /Add Another Child/i });
        fireEvent.click(addChildBtn);
        fireEvent.click(addChildBtn);

        expect(screen.getByText(/Child #3/i)).toBeDefined();
        expect(screen.queryByRole('alert')).toBeNull();

        // The fourth click is refused, and the family is sent to the table.
        fireEvent.click(addChildBtn);

        expect(screen.queryByText(/Child #4/i)).toBeNull();
        expect(screen.getByRole('alert').textContent).toMatch(/more than 3 children must register in person/i);
    });

    it('requires a school name for every child', async () => {
        render(<HolidayRegistrationClient />);
        switchToEnglish();

        fireEvent.change(screen.getByPlaceholderText(/e\.g\. Maria Gonzalez/i), {
            target: { value: 'Test Parent' },
        });
        fireEvent.change(screen.getByPlaceholderText(/e\.g\. \(650\) 555-0123/i), {
            target: { value: '650-555-0111' },
        });
        fireEvent.change(screen.getByPlaceholderText(/e\.g\. Alexander Gonzalez/i), {
            target: { value: 'Child 1' },
        });
        const birthdateInput = document.querySelector('input[type="date"]') as HTMLInputElement;
        fireEvent.change(birthdateInput, { target: { value: '2015-06-01' } });

        const schoolInput = screen.getByPlaceholderText(/e\.g\. Mountain View High/i);
        expect((schoolInput as HTMLInputElement).required).toBe(true);

        fireEvent.submit(screen.getByRole('button', { name: /Complete Registration & Get Ticket/i }).closest('form')!);

        await waitFor(() => {
            expect(screen.getByText(/Please enter the school name for each child\./i)).toBeDefined();
        });
        expect(global.fetch).not.toHaveBeenCalled();
    });

    it('uses its own translated validation instead of the browser language bubble', async () => {
        const { container } = render(<HolidayRegistrationClient />);
        const form = container.querySelector('form')!;

        // Native browser validation is disabled so its tooltip cannot appear in
        // the device language on the Spanish form.
        expect(form.noValidate).toBe(true);

        fireEvent.change(screen.getByPlaceholderText(/ej\. María González/i), {
            target: { value: 'Test Parent' },
        });
        fireEvent.change(screen.getByPlaceholderText(/ej\. \(650\) 555-0123/i), {
            target: { value: '650-555-0111' },
        });
        fireEvent.change(screen.getByPlaceholderText(/ej\. Alexander González/i), {
            target: { value: 'Child 1' },
        });
        const birthdateInput = document.querySelector('input[type="date"]') as HTMLInputElement;
        fireEvent.change(birthdateInput, { target: { value: '2015-06-01' } });

        // School intentionally left blank.
        fireEvent.submit(form);

        await waitFor(() => {
            expect(screen.getByText(/Por favor ingrese el nombre de la escuela de cada niño\/a\./i)).toBeDefined();
        });
        expect(global.fetch).not.toHaveBeenCalled();
    });

    it('submits registration without manual slot selection and displays assigned 20-min slot on ticket', async () => {
        render(<HolidayRegistrationClient />);
        switchToEnglish();

        // Fill Parent Name
        const nameInput = screen.getByPlaceholderText(/e\.g\. Maria Gonzalez/i);
        fireEvent.change(nameInput, { target: { value: 'Test Parent' } });

        // Fill Phone
        const phoneInput = screen.getByPlaceholderText(/e\.g\. \(650\) 555-0123/i);
        fireEvent.change(phoneInput, { target: { value: '650-555-0111' } });

        // Fill Child Name
        const childNameInput = screen.getByPlaceholderText(/e\.g\. Alexander Gonzalez/i);
        fireEvent.change(childNameInput, { target: { value: 'Child 1' } });

        // Fill Child Birthdate
        const birthdateInput = document.querySelector('input[type="date"]') as HTMLInputElement;
        fireEvent.change(birthdateInput, { target: { value: '2012-05-15' } });

        // Fill School (now required)
        fireEvent.change(screen.getByPlaceholderText(/e\.g\. Mountain View High/i), {
            target: { value: 'Mountain View High' },
        });

        // Submit form directly without slot selection
        const submitBtn = screen.getByRole('button', { name: /Complete Registration & Get Ticket/i });
        fireEvent.click(submitBtn);

        await waitFor(() => {
            expect(screen.getByText('#88')).toBeDefined();
            expect(screen.getByText('09:00 AM - 09:20 AM')).toBeDefined();
            expect(screen.getByText(/Registration Confirmed!/i)).toBeDefined();
            expect(screen.getByRole('button', { name: /Save \/ Download Image/i })).toBeDefined();
            expect(screen.getByRole('button', { name: /Download PDF/i })).toBeDefined();
            expect(screen.getByRole('button', { name: /Print Ticket/i })).toBeDefined();
            expect(screen.queryByText(/Eligible Items Summary/i)).toBeNull();
            expect(screen.queryByText(/Family Grocery Card/i)).toBeNull();
            expect(screen.getByText(/Please arrive 10 minutes before your assigned time slot and bring your ticket confirmation on your phone\./i)).toBeDefined();
            expect(screen.getByText(/Official Event Check-In QR Code/i)).toBeDefined();
            expect(screen.getByAltText(/Official Event Check-In QR Code/i)).toBeDefined();
            expect(screen.getByText(/Event Date/i)).toBeDefined();
            expect(screen.getByRole('button', { name: /Add to Calendar/i })).toBeDefined();
            expect(screen.getByRole('link', { name: /Get Directions/i })).toBeDefined();
            expect(screen.getByText(/ticket image is saving automatically/i)).toBeDefined();

            const requestBody = JSON.parse((global.fetch as any).mock.calls[0][1].body);
            expect(requestBody.language).toBe('en');
            expect(requestBody.children[0].school).toBe('Mountain View High');
        });
    });

    it('title-cases child names on blur and in the submitted payload', async () => {
        render(<HolidayRegistrationClient />);
        switchToEnglish();

        fireEvent.change(screen.getByPlaceholderText(/e\.g\. Maria Gonzalez/i), { target: { value: 'Test Parent' } });
        fireEvent.change(screen.getByPlaceholderText(/e\.g\. \(650\) 555-0123/i), { target: { value: '650-555-0111' } });

        const childNameInput = screen.getByPlaceholderText(/e\.g\. Alexander Gonzalez/i) as HTMLInputElement;
        fireEvent.change(childNameInput, { target: { value: "  mary o'brien " } });
        fireEvent.blur(childNameInput);
        expect(childNameInput.value).toBe("Mary O'Brien");

        fireEvent.change(childNameInput, { target: { value: 'hernandez' } });
        fireEvent.change(document.querySelector('input[type="date"]') as HTMLInputElement, {
            target: { value: '2012-05-15' },
        });
        fireEvent.change(screen.getByPlaceholderText(/e\.g\. Mountain View High/i), {
            target: { value: 'Mountain View High' },
        });

        fireEvent.click(screen.getByRole('button', { name: /Complete Registration & Get Ticket/i }));

        await waitFor(() => {
            const requestBody = JSON.parse((global.fetch as any).mock.calls[0][1].body);
            expect(requestBody.children[0].name).toBe('Hernandez');
        });
    });

    it('requires child birthdate and shows error when missing', async () => {
        render(<HolidayRegistrationClient />);
        switchToEnglish();

        fireEvent.change(screen.getByPlaceholderText(/e\.g\. Maria Gonzalez/i), {
            target: { value: 'Test Parent' },
        });
        fireEvent.change(screen.getByPlaceholderText(/e\.g\. \(650\) 555-0123/i), {
            target: { value: '650-555-0111' },
        });
        fireEvent.change(screen.getByPlaceholderText(/e\.g\. Alexander Gonzalez/i), {
            target: { value: 'Child 1' },
        });

        // Submit form without entering birthdate
        const submitBtn = screen.getByRole('button', { name: /Complete Registration & Get Ticket/i });
        fireEvent.submit(submitBtn.closest('form')!);

        await waitFor(() => {
            expect(screen.getByText(/Please enter the child's birthdate\./i)).toBeDefined();
        });
    });

    it('auto-populates read-only age when birthdate is entered', () => {
        render(<HolidayRegistrationClient />);
        switchToEnglish();

        const birthdateInput = document.querySelector('input[type="date"]') as HTMLInputElement;
        expect(birthdateInput.required).toBe(true);

        const ageInput = screen.getByLabelText(/Age \(0–18\)/i) as HTMLInputElement;
        expect(ageInput.readOnly).toBe(true);
        expect(ageInput.value).toBe('—');

        const currentYear = new Date().getFullYear();
        fireEvent.change(birthdateInput, { target: { value: `${currentYear - 8}-01-01` } });

        expect(ageInput.value).toContain('8');
    });

    it('allows an 18-year-old child to register', async () => {
        render(<HolidayRegistrationClient />);
        switchToEnglish();

        fireEvent.change(screen.getByPlaceholderText(/e\.g\. Maria Gonzalez/i), {
            target: { value: 'Test Parent' },
        });
        fireEvent.change(screen.getByPlaceholderText(/e\.g\. \(650\) 555-0123/i), {
            target: { value: '650-555-0111' },
        });
        fireEvent.change(screen.getByPlaceholderText(/e\.g\. Alexander Gonzalez/i), {
            target: { value: 'Eligible Teen' },
        });
        const birthdateInput = document.querySelector('input[type="date"]') as HTMLInputElement;
        const currentYear = new Date().getFullYear();
        fireEvent.change(birthdateInput, { target: { value: `${currentYear - 18}-01-01` } });
        fireEvent.change(screen.getByPlaceholderText(/e\.g\. Mountain View High/i), {
            target: { value: 'Mountain View High' },
        });

        const submitBtn = screen.getByRole('button', { name: /Complete Registration & Get Ticket/i });
        fireEvent.submit(submitBtn.closest('form')!);

        await waitFor(() => expect(global.fetch).toHaveBeenCalledWith(
            '/api/holiday/register',
            expect.objectContaining({
                method: 'POST',
                body: expect.stringContaining('"age":18'),
            }),
        ));
    });

    it('shows the over-age error in Spanish when Spanish is selected', async () => {
        render(<HolidayRegistrationClient />);

        fireEvent.change(screen.getByPlaceholderText(/ej\. María González/i), {
            target: { value: 'Test Parent' },
        });
        fireEvent.change(screen.getByPlaceholderText(/ej\. \(650\) 555-0123/i), {
            target: { value: '650-555-0111' },
        });
        fireEvent.change(screen.getByPlaceholderText(/ej\. Alexander González/i), {
            target: { value: 'Chico Grande' },
        });
        const birthdateInput = document.querySelector('input[type="date"]') as HTMLInputElement;
        const currentYear = new Date().getFullYear();
        fireEvent.change(birthdateInput, { target: { value: `${currentYear - 19}-01-01` } });
        fireEvent.change(screen.getByPlaceholderText(/ej\. Mountain View High/i), {
            target: { value: 'Escuela Primaria' },
        });

        const submitBtn = screen.getByRole('button', { name: /Completar Registro/i });
        fireEvent.submit(submitBtn.closest('form')!);

        await waitFor(() => {
            expect(screen.getByText(/Chico Grande tiene más de 18 años y no es elegible/i)).toBeDefined();
        });
        expect(global.fetch).not.toHaveBeenCalled();
    });

    it('does not display gift card or grocery card badges for children or teens during registration', () => {
        render(<HolidayRegistrationClient />);

        const birthdateInput = document.querySelector('input[type="date"]') as HTMLInputElement;
        const currentYear = new Date().getFullYear();
        // Set teen age (16 years old)
        fireEvent.change(birthdateInput, { target: { value: `${currentYear - 16}-01-01` } });

        expect(screen.queryByText(/Gift Card/i)).toBeNull();
        expect(screen.queryByText(/Grocery Card/i)).toBeNull();
    });

    it('sends the hidden website field so automated form fillers are rejected server-side', async () => {
        const { container } = render(<HolidayRegistrationClient />);
        switchToEnglish();

        const websiteInput = container.querySelector<HTMLInputElement>('input[name="website"]');
        expect(websiteInput).not.toBeNull();

        fireEvent.change(websiteInput!, { target: { value: 'https://spam.example' } });
        fireEvent.change(screen.getByPlaceholderText(/e\.g\. Maria Gonzalez/i), {
            target: { value: 'Test Parent' },
        });
        fireEvent.change(screen.getByPlaceholderText(/e\.g\. \(650\) 555-0123/i), {
            target: { value: '650-555-0111' },
        });
        fireEvent.change(screen.getByPlaceholderText(/e\.g\. Alexander Gonzalez/i), {
            target: { value: 'Child 1' },
        });
        const birthdateInput = document.querySelector('input[type="date"]') as HTMLInputElement;
        fireEvent.change(birthdateInput, { target: { value: '2015-06-01' } });
        fireEvent.change(screen.getByPlaceholderText(/e\.g\. Mountain View High/i), {
            target: { value: 'Mountain View High' },
        });

        fireEvent.click(screen.getByRole('button', { name: /Complete Registration & Get Ticket/i }));

        await waitFor(() => expect(global.fetch).toHaveBeenCalled());
        const requestBody = JSON.parse((global.fetch as any).mock.calls[0][1].body);
        expect(requestBody.website).toBe('https://spam.example');
    });

    it('limits phone number to 10 digits and formats standard US display', () => {
        render(<HolidayRegistrationClient />);

        const phoneInput = screen.getByPlaceholderText(/ej\. \(650\) 555-0123/i) as HTMLInputElement;

        // Type 12 digits — should be capped at 10 digits
        fireEvent.change(phoneInput, { target: { value: '650555012399' } });
        expect(phoneInput.value).toBe('(650) 555-0123');
    });

    it('shows error when phone number has fewer than 10 digits', async () => {
        render(<HolidayRegistrationClient />);
        switchToEnglish();

        fireEvent.change(screen.getByPlaceholderText(/e\.g\. Maria Gonzalez/i), {
            target: { value: 'Test Parent' },
        });
        fireEvent.change(screen.getByPlaceholderText(/e\.g\. \(650\) 555-0123/i), {
            target: { value: '650-555' },
        });
        fireEvent.change(screen.getByPlaceholderText(/e\.g\. Alexander Gonzalez/i), {
            target: { value: 'Child 1' },
        });
        const birthdateInput = document.querySelector('input[type="date"]') as HTMLInputElement;
        fireEvent.change(birthdateInput, { target: { value: '2015-06-01' } });

        fireEvent.submit(screen.getByRole('button', { name: /Complete Registration & Get Ticket/i }).closest('form')!);

        await waitFor(() => {
            expect(screen.getByText(/Please enter a valid phone number\./i)).toBeDefined();
        });
    });

    it('supports saving ticket as image and downloading as PDF', async () => {
        const { downloadTicketImage, downloadTicketPdf } = await import('@/lib/holiday/ticketImage');
        render(<HolidayRegistrationClient />);
        switchToEnglish();

        fireEvent.change(screen.getByPlaceholderText(/e\.g\. Maria Gonzalez/i), {
            target: { value: 'Test Parent' },
        });
        fireEvent.change(screen.getByPlaceholderText(/e\.g\. \(650\) 555-0123/i), {
            target: { value: '650-555-0111' },
        });
        fireEvent.change(screen.getByPlaceholderText(/e\.g\. Alexander Gonzalez/i), {
            target: { value: 'Child 1' },
        });
        const birthdateInput = document.querySelector('input[type="date"]') as HTMLInputElement;
        fireEvent.change(birthdateInput, { target: { value: '2015-06-01' } });
        fireEvent.change(screen.getByPlaceholderText(/e\.g\. Mountain View High/i), {
            target: { value: 'Mountain View High' },
        });

        fireEvent.click(screen.getByRole('button', { name: /Complete Registration & Get Ticket/i }));

        await waitFor(() => {
            expect(screen.getByText('#88')).toBeDefined();
        });

        // Confirmation renders before React necessarily runs the download effect.
        await waitFor(() => {
            expect(downloadTicketImage).toHaveBeenCalledWith(
                expect.objectContaining({ ticketNumber: 88 }),
                { auto: true }
            );
        });

        const saveImgBtn = screen.getByRole('button', { name: /Save \/ Download Image/i });
        fireEvent.click(saveImgBtn);

        await waitFor(() => {
            expect(downloadTicketImage).toHaveBeenCalledWith(
                expect.objectContaining({ ticketNumber: 88 }),
                { auto: false }
            );
        });

        const downloadPdfBtn = screen.getByRole('button', { name: /Download PDF/i });
        fireEvent.click(downloadPdfBtn);

        await waitFor(() => {
            expect(downloadTicketPdf).toHaveBeenCalledWith(
                expect.objectContaining({ ticketNumber: 88 })
            );
        });
    });

    it('cancels the pending automatic download when the user clicks Download Image first', async () => {
        const { downloadTicketImage } = await import('@/lib/holiday/ticketImage');
        (downloadTicketImage as any).mockClear();

        const rafCallbacks: FrameRequestCallback[] = [];
        let nextRafId = 1;
        const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
            rafCallbacks.push(cb);
            return nextRafId++;
        });
        const cancelRafSpy = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});

        try {
            render(<HolidayRegistrationClient />);

            fireEvent.click(screen.getByRole('button', { name: 'English' }));
            fireEvent.change(screen.getByPlaceholderText(/e\.g\. Maria Gonzalez/i), {
                target: { value: 'Quick Clicker' },
            });
            fireEvent.change(screen.getByPlaceholderText(/e\.g\. \(650\) 555-0123/i), {
                target: { value: '650-555-0111' },
            });
            fireEvent.change(screen.getByPlaceholderText(/e\.g\. Alexander Gonzalez/i), {
                target: { value: 'Child 1' },
            });
            const birthdateInput = document.querySelector('input[type="date"]') as HTMLInputElement;
            fireEvent.change(birthdateInput, { target: { value: '2015-06-01' } });
            fireEvent.change(screen.getByPlaceholderText(/e\.g\. Mountain View High/i), {
                target: { value: 'Mountain View High' },
            });

            fireEvent.click(screen.getByRole('button', { name: /Complete Registration & Get Ticket/i }));

            await waitFor(() => {
                expect(screen.getByText('#88')).toBeDefined();
            });

            const pendingRafs = rafCallbacks.splice(0);
            for (const cb of pendingRafs) cb(0);

            fireEvent.click(screen.getByRole('button', { name: /Save \/ Download Image/i }));

            await waitFor(() => {
                expect(downloadTicketImage).toHaveBeenCalledWith(
                    expect.objectContaining({ ticketNumber: 88 }),
                    { auto: false }
                );
            });

            await new Promise((resolve) => setTimeout(resolve, 200));

            expect(downloadTicketImage).toHaveBeenCalledTimes(1);
        } finally {
            rafSpy.mockRestore();
            cancelRafSpy.mockRestore();
        }
    });

    it('keeps the ticket in the language the family used on the form', async () => {
        const { downloadTicketImage } = await import('@/lib/holiday/ticketImage');
        render(<HolidayRegistrationClient />);

        fireEvent.change(screen.getByPlaceholderText(/ej\. María González/i), {
            target: { value: 'Test Parent' },
        });
        fireEvent.change(screen.getByPlaceholderText(/ej\. \(650\) 555-0123/i), {
            target: { value: '650-555-0111' },
        });
        fireEvent.change(screen.getByPlaceholderText(/ej\. Alexander González/i), {
            target: { value: 'Child 1' },
        });
        const birthdateInput = document.querySelector('input[type="date"]') as HTMLInputElement;
        fireEvent.change(birthdateInput, { target: { value: '2015-06-01' } });
        fireEvent.change(screen.getByPlaceholderText(/ej\. Mountain View High/i), {
            target: { value: 'Escuela Primaria' },
        });

        fireEvent.click(screen.getByRole('button', { name: /Completar Registro y Obtener Boleto/i }));

        await waitFor(() => {
            expect(screen.getByText('#88')).toBeDefined();
        });

        const requestBody = JSON.parse((global.fetch as any).mock.calls[0][1].body);
        expect(requestBody.language).toBe('es');

        await waitFor(() => {
            expect(downloadTicketImage).toHaveBeenCalledWith(
                expect.objectContaining({ ticketNumber: 88, language: 'es' }),
                { auto: true }
            );
        });
    });

    it('shows age group labels in the selected language', () => {
        render(<HolidayRegistrationClient />);

        const birthdateInput = document.querySelector('input[type="date"]') as HTMLInputElement;
        const currentYear = new Date().getFullYear();
        fireEvent.change(birthdateInput, { target: { value: `${currentYear - 8}-01-01` } });

        expect(screen.getByText('Niño/a (5-12)')).toBeDefined();
    });

    it('strips a pasted +1 country code from the phone number', () => {
        render(<HolidayRegistrationClient />);
        switchToEnglish();

        const phoneInput = screen.getByPlaceholderText(/e\.g\. \(650\) 555-0123/i) as HTMLInputElement;
        fireEvent.change(phoneInput, { target: { value: '+1 (650) 555-0123' } });

        expect(phoneInput.value).toBe('(650) 555-0123');
    });

    it('bounds the birthdate field and rejects a future date', async () => {
        render(<HolidayRegistrationClient />);
        switchToEnglish();

        const birthdateInput = document.querySelector('input[type="date"]') as HTMLInputElement;
        expect(birthdateInput.max).toBe(todayPacificDateString());
        expect(birthdateInput.min).toBeDefined();

        fireEvent.change(screen.getByPlaceholderText(/e\.g\. Maria Gonzalez/i), {
            target: { value: 'Test Parent' },
        });
        fireEvent.change(screen.getByPlaceholderText(/e\.g\. \(650\) 555-0123/i), {
            target: { value: '650-555-0111' },
        });
        fireEvent.change(screen.getByPlaceholderText(/e\.g\. Alexander Gonzalez/i), {
            target: { value: 'Child 1' },
        });

        const tomorrow = new Date();
        tomorrow.setDate(tomorrow.getDate() + 1);
        const futureIso = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, '0')}-${String(tomorrow.getDate()).padStart(2, '0')}`;
        fireEvent.change(birthdateInput, { target: { value: futureIso } });
        fireEvent.change(screen.getByPlaceholderText(/e\.g\. Mountain View High/i), {
            target: { value: 'Mountain View High' },
        });

        fireEvent.submit(screen.getByRole('button', { name: /Complete Registration & Get Ticket/i }).closest('form')!);

        await waitFor(() => {
            expect(screen.getByText(/valid birthdate that is not in the future/i)).toBeDefined();
        });
        expect(global.fetch).not.toHaveBeenCalled();
    });

    it('submits the not-in-school marker when a child has no school yet', async () => {
        render(<HolidayRegistrationClient />);
        switchToEnglish();

        fireEvent.change(screen.getByPlaceholderText(/e\.g\. Maria Gonzalez/i), {
            target: { value: 'Test Parent' },
        });
        fireEvent.change(screen.getByPlaceholderText(/e\.g\. \(650\) 555-0123/i), {
            target: { value: '650-555-0111' },
        });
        fireEvent.change(screen.getByPlaceholderText(/e\.g\. Alexander Gonzalez/i), {
            target: { value: 'Toddler' },
        });

        const currentYear = new Date().getFullYear();
        const birthdateInput = document.querySelector('input[type="date"]') as HTMLInputElement;
        fireEvent.change(birthdateInput, { target: { value: `${currentYear - 2}-01-01` } });

        fireEvent.click(screen.getByLabelText(/Not in school yet/i));

        const schoolInput = screen.getByPlaceholderText(/e\.g\. Mountain View High/i) as HTMLInputElement;
        expect(schoolInput.disabled).toBe(true);

        fireEvent.submit(screen.getByRole('button', { name: /Complete Registration & Get Ticket/i }).closest('form')!);

        await waitFor(() => {
            expect(global.fetch).toHaveBeenCalledWith(
                '/api/holiday/register',
                expect.anything()
            );
        });

        const requestBody = JSON.parse((global.fetch as any).mock.calls[0][1].body);
        expect(requestBody.children[0].school).toBe('not_in_school');
    });

    it('saves an unfinished registration and restores it on the next visit', async () => {
        const firstRender = render(<HolidayRegistrationClient />);

        fireEvent.change(screen.getByPlaceholderText(/ej\. María González/i), {
            target: { value: 'Draft Parent' },
        });

        await waitFor(() => {
            expect(localStorage.setItem).toHaveBeenCalled();
        });

        const lastCall = (localStorage.setItem as any).mock.calls.at(-1);
        expect(lastCall[0]).toContain('holiday-registration-draft');
        expect(lastCall[1]).toContain('Draft Parent');

        firstRender.unmount();
        render(<HolidayRegistrationClient />);

        expect(screen.getByDisplayValue('Draft Parent')).toBeDefined();
    });

    it('recomputes child age from birthdate when restoring a draft whose stored age was 0', async () => {
        const currentYear = new Date().getFullYear();
        const bday15 = `${currentYear - 15}-01-01`;
        localStorage.setItem(
            `holiday-registration-draft-${currentYear}`,
            JSON.stringify({
                language: 'en',
                parentName: 'Sample Parent',
                phone: '(650) 555-0109',
                selectedCity: 'Mountain View',
                housingStatus: 'house_apartment',
                incomeRange: '0_40k',
                children: [
                    {
                        id: '1',
                        name: 'Sample Teen',
                        birthdate: bday15,
                        age: 0,
                        school: 'Mountain View High',
                        notInSchool: false,
                    },
                ],
            })
        );

        render(<HolidayRegistrationClient />);

        const ageInput = screen.getByLabelText(/Age \(0–18\)/i) as HTMLInputElement;
        expect(ageInput.value).toBe('15');

        fireEvent.submit(
            screen.getByRole('button', { name: /Complete Registration & Get Ticket/i }).closest('form')!
        );

        await waitFor(() => expect(global.fetch).toHaveBeenCalled());
        const requestBody = JSON.parse((global.fetch as any).mock.calls[0][1].body);
        expect(requestBody.children[0].age).toBe(15);
    });

    it('warns when the phone number may already be registered', async () => {
        (global.fetch as any).mockImplementation((url: string) => {
            if (url.includes('/api/holiday/duplicate-check')) {
                return Promise.resolve({ ok: true, json: async () => ({ exists: true }) });
            }
            return Promise.resolve({ ok: false, json: async () => ({}) });
        });

        render(<HolidayRegistrationClient />);
        switchToEnglish();

        const phoneInput = screen.getByPlaceholderText(/e\.g\. \(650\) 555-0123/i);
        fireEvent.change(phoneInput, { target: { value: '6505550111' } });
        fireEvent.blur(phoneInput);

        await waitFor(() => {
            expect(screen.getByText(/may already be registered/i)).toBeDefined();
        });

        const duplicateCall = (global.fetch as any).mock.calls.find(
            (call: any[]) => String(call[0]).includes('/api/holiday/duplicate-check')
        );
        expect(JSON.parse(duplicateCall[1].body).phone).toBe('(650) 555-0111');
    });

    it('finds an existing ticket by phone and parent name', async () => {
        (global.fetch as any).mockImplementation((url: string) => {
            if (url.includes('/api/holiday/lookup')) {
                return Promise.resolve({
                    ok: true,
                    json: async () => ({
                        registration: {
                            ticketNumber: 77,
                            timeSlot: '10:00 AM - 10:20 AM',
                            parentName: 'Example Parent',
                            phone: '(650) 555-0122',
                            city: 'Mountain View',
                            childrenCount: 2,
                            language: 'es',
                            qrCodeDataUrl: 'data:image/png;base64,mockqr',
                        },
                    }),
                });
            }
            return Promise.resolve({ ok: false, json: async () => ({}) });
        });

        render(<HolidayRegistrationClient />);

        fireEvent.click(screen.getByRole('button', { name: /Buscar Mi Boleto/i }));

        const dialog = screen.getByRole('dialog');
        fireEvent.change(within(dialog).getByLabelText(/Nombre del Padre \/ Tutor/i), {
            target: { value: 'Example Parent' },
        });
        fireEvent.change(within(dialog).getByLabelText(/Número de Teléfono/i), {
            target: { value: '650-555-0122' },
        });

        fireEvent.submit(within(dialog).getByRole('button', { name: /Buscar Boleto/i }).closest('form')!);

        await waitFor(() => {
            expect(screen.getByText('#77')).toBeDefined();
            expect(screen.getByText('10:00 AM - 10:20 AM')).toBeDefined();
        });

        const lookupCall = (global.fetch as any).mock.calls.find(
            (call: any[]) => String(call[0]).includes('/api/holiday/lookup')
        );
        const lookupBody = JSON.parse(lookupCall[1].body);
        expect(lookupBody.language).toBe('es');
        expect(lookupBody.parentName).toBe('Example Parent');
    });

    it('shows the privacy notice about the information collected', () => {
        render(<HolidayRegistrationClient />);

        expect(screen.getByText(/Cómo Usamos Su Información/i)).toBeDefined();
        expect(screen.getByText(/No la vendemos ni la compartimos/i)).toBeDefined();
    });

    it('shows waitlist status without ticket download actions', async () => {
        vi.mocked(global.fetch).mockResolvedValue({
            ok: true,
            json: async () => ({
                waitlistStatus: 'waitlisted',
                message: 'Su familia está en la lista de espera.',
            }),
        } as Response);
        render(<HolidayRegistrationClient />);
        fireEvent.click(screen.getByRole('button', { name: /Buscar Mi Boleto/i }));

        const dialog = within(screen.getByRole('dialog'));
        fireEvent.change(dialog.getByLabelText(/Nombre del Padre \/ Tutor/i), { target: { value: 'Example Parent' } });
        fireEvent.change(dialog.getByLabelText(/Número de Teléfono/i), { target: { value: '650-555-0122' } });
        fireEvent.submit(dialog.getByRole('button', { name: /Buscar Boleto/i }).closest('form')!);

        expect(await dialog.findByRole('status')).toHaveTextContent('Su familia está en la lista de espera.');
        expect(dialog.queryByRole('button', { name: /Descargar/i })).not.toBeInTheDocument();
    });

    it('debounces localStorage draft writes during rapid typing and flushes on unmount', () => {
        vi.useFakeTimers();
        try {
            const view = render(<HolidayRegistrationClient />);
            const setItemMock = localStorage.setItem as ReturnType<typeof vi.fn>;
            setItemMock.mockClear();

            const nameInput = screen.getByPlaceholderText(/ej\. María González/i);
            fireEvent.change(nameInput, { target: { value: 'D' } });
            fireEvent.change(nameInput, { target: { value: 'Dr' } });
            fireEvent.change(nameInput, { target: { value: 'Dra' } });
            fireEvent.change(nameInput, { target: { value: 'Draf' } });
            fireEvent.change(nameInput, { target: { value: 'Draft' } });

            // Not written synchronously on every keystroke
            expect(setItemMock).not.toHaveBeenCalled();

            // Unmounting before debounce expires still flushes the latest value
            view.unmount();
            expect(setItemMock).toHaveBeenCalledTimes(1);
            expect(setItemMock.mock.calls[0][1]).toContain('"parentName":"Draft"');
        } finally {
            vi.useRealTimers();
        }
    });

    it('renders trilingual Boy/Girl/Prefer not to say gender options and submits selected values', async () => {
        render(<HolidayRegistrationClient />);

        expect(screen.getByRole('button', { name: 'Niño' })).toBeVisible();
        expect(screen.getByRole('button', { name: 'Niña' })).toBeVisible();
        expect(screen.getByRole('button', { name: 'Prefiero no decir' })).toBeVisible();

        fireEvent.click(screen.getByRole('button', { name: '中文 (Mandarin)' }));
        expect(screen.getByRole('button', { name: '男孩' })).toBeVisible();
        expect(screen.getByRole('button', { name: '女孩' })).toBeVisible();
        expect(screen.getByRole('button', { name: '不愿透露' })).toBeVisible();

        switchToEnglish();
        expect(screen.getByRole('button', { name: 'Boy' })).toBeVisible();
        expect(screen.getByRole('button', { name: 'Girl' })).toBeVisible();
        expect(screen.getByRole('button', { name: 'Prefer not to say' })).toBeVisible();

        fireEvent.change(screen.getByPlaceholderText(/e\.g\. Maria Gonzalez/i), { target: { value: 'Test Parent' } });
        fireEvent.change(screen.getByPlaceholderText(/e\.g\. \(650\) 555-0123/i), { target: { value: '6505550111' } });
        fireEvent.change(screen.getAllByPlaceholderText(/e\.g\. Alexander Gonzalez/i)[0], { target: { value: 'First Child' } });
        fireEvent.change(document.querySelectorAll('input[type="date"]')[0], { target: { value: '2018-04-10' } });
        fireEvent.change(screen.getAllByPlaceholderText(/e\.g\. Mountain View High/i)[0], { target: { value: 'Castro Elementary' } });
        fireEvent.click(screen.getByRole('button', { name: 'Girl' }));

        fireEvent.click(screen.getByRole('button', { name: /Add Another Child/i }));
        fireEvent.change(screen.getAllByPlaceholderText(/e\.g\. Alexander Gonzalez/i)[1], { target: { value: 'Second Child' } });
        fireEvent.change(document.querySelectorAll('input[type="date"]')[1], { target: { value: '2020-07-15' } });
        fireEvent.change(screen.getAllByPlaceholderText(/e\.g\. Mountain View High/i)[1], { target: { value: 'Castro Elementary' } });
        fireEvent.click(screen.getAllByRole('button', { name: 'Prefer not to say' })[1]);

        fireEvent.click(screen.getByRole('button', { name: /Complete Registration & Get Ticket/i }));

        await waitFor(() => {
            expect(screen.getByText(/#88/)).toBeVisible();
        });
        const registerCall = (global.fetch as ReturnType<typeof vi.fn>).mock.calls.find(
            (call) => String(call[0]).includes('/api/holiday/register')
        );
        const body = JSON.parse(registerCall![1].body);
        expect(body.children[0].gender).toBe('girl');
        expect(body.children[1].gender).toBe('prefer_not_to_say');
    });

    it('restores selected child gender from localStorage draft', () => {
        const key = Object.keys(localStorage).find((k) => k.startsWith('holiday-registration-draft-')) ||
            `holiday-registration-draft-${todayPacificDateString().slice(0, 4)}`;
        vi.mocked(localStorage.getItem).mockImplementation((storageKey: string) =>
            storageKey === key
                ? JSON.stringify({
                    language: 'en',
                    children: [
                        { id: '1', name: 'Draft Kid', birthdate: '2019-01-01', age: 7, school: 'School', notInSchool: false, gender: 'boy' },
                    ],
                })
                : null
        );

        render(<HolidayRegistrationClient />);

        expect(screen.getByRole('button', { name: 'Boy' })).toHaveAttribute('aria-pressed', 'true');
        expect(screen.getByRole('button', { name: 'Girl' })).toHaveAttribute('aria-pressed', 'false');
    });
});
