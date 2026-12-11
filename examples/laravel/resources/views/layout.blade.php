<!doctype html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="csrf-token" content="{{ csrf_token() }}">
    <title>@yield('title', 'Space login starter')</title>
    <link rel="stylesheet" href="/css/app.css">
</head>
<body>
    <main class="card">
        @yield('content')
    </main>
    @stack('scripts')
</body>
</html>
