<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/lockup-dark.svg">
    <img src="docs/brand/lockup-light.svg" alt="scout" width="300">
  </picture>
</h1>

<p align="center"><strong>Trước khi sửa một hàm: ai đang gọi nó?</strong></p>

scout đưa ra cây người gọi của một hàm (hoặc một dòng `file:dòng` trong stack trace), đi ngược lên tới route, lệnh, sự kiện bị ảnh hưởng. Dùng được từ dòng lệnh và qua MCP cho Claude Code, Codex.

Hỗ trợ PHP, Laravel, JavaScript/TypeScript, Vue, Svelte, Python, Rust.

## Ví dụ

```bash
scout callers 'OrderService::place'
```

```text
OrderService::place  app/Services/OrderService.php:42
├─ CheckoutController::store  [call]  app/Http/Controllers/CheckoutController.php:30
│  └─ route POST /checkout  [route]
└─ RetryFailedOrders::handle  [call]  app/Jobs/RetryFailedOrders.php:18
```

## Cài đặt

Cần Rust ([rustup.rs](https://rustup.rs)).

```bash
git clone https://github.com/robertspace/scout.git ~/www/scout && ~/www/scout/install.sh
```

Lệnh này tạo lệnh `scout`, gắn MCP server và hook cho Claude Code, Codex. Gỡ bằng `scout uninstall`.

## Dùng

```bash
scout callers 'OrderService::place'               # PHP: tên class
scout callers 'src/utils/price.js#formatPrice'    # JS/TS/Python/Rust: file#tên
scout callers app/Services/OrderService.php:57    # từ stack trace
scout locate  app/Services/OrderService.php:57    # dòng này thuộc hàm nào
scout status                                      # trạng thái, tiến trình nền
```

Mỗi người gọi có mức chắc chắn `exact`, `likely` hoặc `unresolved`.

Chi tiết cách hoạt động, hook, giới hạn theo ngôn ngữ: [docs/usage.md](docs/usage.md).
