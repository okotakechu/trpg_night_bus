import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Route } from './route';

describe('Route', () => {
  let component: Route;
  let fixture: ComponentFixture<Route>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Route],
      providers: [provideRouter([])],
    }).compileComponents();

    fixture = TestBed.createComponent(Route);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create and render JCT/IC markers matching SA traffic board', () => {
    expect(component).toBeTruthy();
    const text = (fixture.nativeElement as HTMLElement).textContent || '';
    expect(text).toContain('豊田JCT');
    expect(text).toContain('四日市JCT');
    expect(text).toContain('土山IC');
    expect(text).toContain('草津JCT');
    expect(text).toContain('鈴鹿トンネル');
  });
});
