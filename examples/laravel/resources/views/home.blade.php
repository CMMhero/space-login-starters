@extends('layout')

@section('title', 'Home')

@section('content')
    <h1>Hello, {{ $user['name'] ?: 'there' }}</h1>
    <p class="muted">{{ $user['email'] }} <span class="badge badge-{{ $user['role'] }}">{{ $user['role'] }}</span></p>

    <div class="row">
        <button type="button" data-call="/api/hello">GET /api/hello</button>
        <button type="button" data-call="/api/admin/stats">GET /api/admin/stats (admin only)</button>
    </div>
    <pre id="out" aria-live="polite">Press a button.</pre>

    <form method="post" action="/api/auth/logout">
        @csrf
        <button type="submit" class="secondary">Sign out</button>
    </form>
@endsection

@push('scripts')
<script>
    const out = document.getElementById('out');
    const token = document.querySelector('meta[name="csrf-token"]').content;
    document.querySelectorAll('[data-call]').forEach((btn) => btn.addEventListener('click', async () => {
        const res = await fetch(btn.dataset.call, {
            credentials: 'same-origin',
            headers: { Accept: 'application/json', 'X-CSRF-TOKEN': token },
        });
        out.textContent = res.status + ' ' + res.statusText + '\n' + JSON.stringify(await res.json().catch(() => ({})), null, 2);
        if (res.status === 401) location.reload(); // session ran out: re-run the sign-in check
    }));
</script>
@endpush
