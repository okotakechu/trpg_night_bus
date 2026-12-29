import { ComponentFixture, TestBed } from '@angular/core/testing';

import { Timeout } from './timeout';

describe('TimeoutComponent', () => {
  let component: Timeout;
  let fixture: ComponentFixture<Timeout>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Timeout]
    })
    .compileComponents();

    fixture = TestBed.createComponent(Timeout);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
