import { ComponentFixture, TestBed } from '@angular/core/testing';
import { SeatPopup } from './seat-popup';

describe('SeatPopup', () => {
  let component: SeatPopup;
  let fixture: ComponentFixture<SeatPopup>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SeatPopup],
    }).compileComponents();

    fixture = TestBed.createComponent(SeatPopup);
    component = fixture.componentInstance;
    component.seat = { row: 0, col: 2, name: null };
    component.playerName = '高橋蓮';
    component.isEditableSeat = true;
    fixture.detectChanges();
  });

  it('should create and emit register / unregister events for seat 1-C', () => {
    expect(component).toBeTruthy();
    expect(component.isRegistered).toBeFalse();

    const emitted: Array<{ row: number; col: number; name: string | null }> = [];
    component.save.subscribe((v) => emitted.push(v));

    component.onRegisterSelf();
    expect(emitted[0]).toEqual({ row: 0, col: 2, name: '高橋蓮' });

    component.onUnregisterSelf();
    expect(emitted[1]).toEqual({ row: 0, col: 2, name: '' });
  });
});
