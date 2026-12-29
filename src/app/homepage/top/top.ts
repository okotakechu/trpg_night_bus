import { Component, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { catchError } from 'rxjs/operators';
import { of } from 'rxjs';
import { MarkdownModule } from 'ngx-markdown';

interface NewsItem {
  date: string;
  title: string;
  contentUrl: string;
}
@Component({
  selector: 'app-top',
  imports: [CommonModule, MarkdownModule],
  templateUrl: './top.html',
  styleUrl: './top.css'
})
export class Top {
  @Output() moveToTimeout = new EventEmitter<void>();
  @Output() init = new EventEmitter<void>();

  timeoutDuration = 5000; // 5秒
  currentNews: NewsItem | null = null;
  currentNewsContent: string = '';
  isNewsOpen = false;

  constructor(
    private router: Router,
    private http: HttpClient
  ) { }

  // ニュースデータ
  newsList: NewsItem[] = [
    {
      date: '20xx/12/27',
      title: 'システム障害のお知らせ',
      contentUrl: 'news/systemError.md'
    },
    {
      date: '20xx/09/01 ',
      title: 'お客様アンケート実施中のお知らせ',
      contentUrl: 'news/questionnaire.md'
    },
    {
      date: '20xx/07/01',
      title: '自動運転バス運行開始のお知らせ',
      contentUrl: 'news/autonomousDrive.md'
    }
  ];

  ngAfterViewInit() {
    this.init.emit();
  }

  openNews(news: NewsItem) {
    this.currentNews = news;
    this.isNewsOpen = true;

    // Markdownファイルを取得
    this.http.get(news.contentUrl, { responseType: 'text' })
      .pipe(catchError(() => of('ニュース内容を読み込めませんでした。')))
      .subscribe(content => {
        this.currentNewsContent = content;
      });
  }

  closeNews() {
    this.isNewsOpen = false;
    this.currentNews = null;
  }

  isLoading = false;

  openLoading() {
    this.isLoading = true;

    const timeout = setTimeout(() => {
      this.isLoading = false;
      this.moveToTimeout.emit();
    }, this.timeoutDuration);
  }
}

