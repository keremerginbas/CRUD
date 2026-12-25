<?php
declare(strict_types=1);

namespace BlogPanel\Publisher;

use BlogPanel\CpanelClient;
use BlogPanel\WhmClient;

final class PublisherFactory
{
    public const METHODS = [
        'static'       => 'Statik HTML (WHM üzerinden dosya yazar)',
        'wordpress'    => 'WordPress (REST API + Uygulama Şifresi)',
        'static_local' => 'Statik HTML (panel ile aynı sunucu, doğrudan dosya)',
        'static_cpanel' => 'Statik HTML (başka sunucudaki cPanel hesabı, API token ile)',
    ];

    public static function for(array $domain): PublisherInterface
    {
        return match ($domain['publish_method']) {
            'wordpress'    => new WordPressPublisher(),
            'static'       => new StaticPublisher(new CpanelFileWriter(new WhmAccount(WhmClient::fromSettings(), (string) $domain['cpanel_user']))),
            'static_cpanel' => new StaticPublisher(new CpanelFileWriter(CpanelClient::forDomain($domain))),
            'static_local' => new StaticPublisher(new LocalFileWriter()),
            default        => throw new \RuntimeException('Bilinmeyen yayın yöntemi: ' . $domain['publish_method']),
        };
    }
}
