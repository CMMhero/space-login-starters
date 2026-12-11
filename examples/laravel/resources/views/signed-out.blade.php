@extends('layout')

@section('title', $heading)

@section('content')
    <h1>{{ $heading }}</h1>
    @include('partials.login-error')
    <p class="muted">This only signs you out of this app. Your Space session stays open.</p>
    <p><a class="button" href="/api/auth/login">Sign in with Space</a></p>
@endsection
