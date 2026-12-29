import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { provideMarkdown } from 'ngx-markdown';
import { Top } from './top';

describe('Top', () => {
  let component: Top;
  let fixture: ComponentFixture<Top>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Top],
      providers: [provideRouter([]), provideHttpClient(), provideMarkdown()],
    }).compileComponents();

    fixture = TestBed.createComponent(Top);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create with 3 news items', () => {
    expect(component).toBeTruthy();
    expect(component.newsList.length).toBe(3);
  });
});
