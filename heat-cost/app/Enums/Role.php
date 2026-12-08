<?php

namespace App\Enums;

enum Role: string
{
    case Manager = 'manager';
    case Owner = 'owner';
}
